import 'server-only';

import { asc, eq } from 'drizzle-orm';
import {
  computeJobScheduleMatch,
  deduplicateAndFilterJobs,
  haversineDistanceKm,
  type JobScheduleMatch,
} from '@/domain/jobLogic';
import { uuidSchema } from '@/domain/schemas';
import type {
  ApplicationRecord,
  BusyScheduleMap,
  CanonicalJob,
  CommunityPost,
  Company,
  DedupeStats,
  JobShift,
  JobStatus,
  MapJobItem,
  RawJobListing,
  ShiftPeriod,
  StudentAnchorPoint,
  StudentAnchorZone,
} from '@/domain/types';
import { getDb } from '@/server/db';
import { withDbRetry } from '@/server/db/retry';
import {
  companies,
  companyPhotos,
  jobEditHistory,
  jobListings,
  jobShifts,
  profiles,
  type JobEditHistoryRow,
  type JobListingRow,
  type JobShiftRow,
} from '@/server/db/schema';
import { getExistingApplicationForJob } from './applications';
import { getCommunityPostsByCompanyId, loadCompaniesWithPhotos, mapCompanyRow } from './community';
import { getAnchorZones, getBusyScheduleByUserId } from './profile';
import { mapAnchorPointFromRow } from './profileMapper';

export interface JobsFilterInput {
  radiusKm?: number;
  minWage?: number;
  minTrust?: number;
  onlyMatchingSchedule?: boolean;
  periods?: ShiftPeriod[];
  search?: string;
  anchorPointPromise?: Promise<StudentAnchorPoint | null>;
  origin?: { lat: number; lng: number };
  status?: JobStatus;
}

export interface JobDetailPayload {
  job: CanonicalJob;
  company: Company;
  shifts: JobShift[];
  scheduleMatch: JobScheduleMatch;
  companyPosts: CommunityPost[];
  existingApplication: ApplicationRecord | null;
  allCompanies: Company[];
  anchorZones: StudentAnchorZone[];
}

export interface JobApplyPayload {
  job: CanonicalJob;
  company: Company;
  shifts: JobShift[];
  scheduleMatch: JobScheduleMatch;
  existingApplication: ApplicationRecord | null;
}

function normalizeSearchToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function mapRawJobListing(
  row: JobListingRow,
  shifts: JobShiftRow[],
  history: JobEditHistoryRow[]
): RawJobListing {
  return {
    id: row.id,
    dedupeKey: row.dedupeKey,
    companyId: row.companyId,
    title: row.title,
    hourlyWageVnd: row.hourlyWageVnd,
    payCycle: row.payCycle,
    shifts: shifts.map((shift) => ({
      id: shift.id,
      label: shift.label,
      days: shift.days,
      startHour: shift.startHour,
      endHour: shift.endHour,
      period: shift.period,
    })),
    description: row.description,
    contractTerms: {
      hasWrittenContract: row.hasWrittenContract,
      depositRequired: row.depositRequired,
      holdIdCard: row.holdIdCard,
      probationNote: row.probationNote,
    },
    sourceName: row.sourceName,
    status: row.status,
    postedAt: row.postedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    editHistory: [...history]
      .sort((a, b) => a.editedAt.getTime() - b.editedAt.getTime())
      .map((entry) => ({
        at: entry.editedAt.toISOString(),
        note: entry.note,
      })),
  };
}

function buildCanonicalJobDetail(
  targetRow: JobListingRow,
  siblingRows: JobListingRow[],
  shiftRows: JobShiftRow[],
  historyRows: JobEditHistoryRow[]
): CanonicalJob {
  const nowMs = Date.now();
  const activeSiblings = siblingRows.filter((row) => {
    const expiresMs = row.expiresAt.getTime();
    return Number.isNaN(expiresMs) || expiresMs > nowMs || row.id === targetRow.id;
  });
  const canonicalGroup = activeSiblings.length > 0 ? activeSiblings : [targetRow];
  const mergedSources = Array.from(new Set(canonicalGroup.map((row) => row.sourceName)));

  const rawJob = mapRawJobListing(targetRow, shiftRows, historyRows);
  return {
    ...rawJob,
    mergedSources,
    duplicateCount: canonicalGroup.length,
  };
}

function matchesSearchQuery(job: CanonicalJob, company: Company, rawQuery: string): boolean {
  const query = normalizeSearchToken(rawQuery);
  if (!query) {
    return true;
  }

  const haystack = normalizeSearchToken(
    `${job.title} ${company.name} ${company.category} ${company.district} ${company.address}`
  );
  return haystack.includes(query);
}

export async function getFilteredJobsForUser(
  userId: string,
  filter?: JobsFilterInput
): Promise<{
  items: MapJobItem[];
  anchorPoint: StudentAnchorPoint | null;
  dedupeStats: DedupeStats;
  busySchedule: BusyScheduleMap;
  syncedAt: string;
}> {
  const db = getDb();
  const hasValidUserId = uuidSchema.safeParse(userId).success;
  const shouldQueryProfile = !filter?.anchorPointPromise && hasValidUserId;
  const safeAnchorPointPromise = filter?.anchorPointPromise
    ? filter.anchorPointPromise.catch(() => null)
    : Promise.resolve(null);

  const [
    profileRows,
    resolvedAnchorPoint,
    busySchedule,
    allCompanies,
    listingRows,
    shiftRows,
    historyRows,
  ] = await Promise.all([
    shouldQueryProfile
      ? withDbRetry(() =>
          db
            .select({
              anchorLabel: profiles.anchorLabel,
              anchorLat: profiles.anchorLat,
              anchorLng: profiles.anchorLng,
            })
            .from(profiles)
            .where(eq(profiles.id, userId))
            .limit(1)
        )
      : Promise.resolve([]),
    safeAnchorPointPromise,
    getBusyScheduleByUserId(userId),
    loadCompaniesWithPhotos(db),
    withDbRetry(() => db.select().from(jobListings)),
    withDbRetry(() => db.select().from(jobShifts)),
    withDbRetry(() => db.select().from(jobEditHistory)),
  ]);

  const listingIdSet = new Set(listingRows.map((row) => row.id));

  const shiftsByJobId = new Map<string, JobShiftRow[]>();
  for (const shift of shiftRows) {
    if (!listingIdSet.has(shift.jobId)) {
      continue;
    }
    const existing = shiftsByJobId.get(shift.jobId);
    if (existing) {
      existing.push(shift);
    } else {
      shiftsByJobId.set(shift.jobId, [shift]);
    }
  }

  const historyByJobId = new Map<string, JobEditHistoryRow[]>();
  for (const entry of historyRows) {
    if (!listingIdSet.has(entry.jobId)) {
      continue;
    }
    const existing = historyByJobId.get(entry.jobId);
    if (existing) {
      existing.push(entry);
    } else {
      historyByJobId.set(entry.jobId, [entry]);
    }
  }

  const rawJobs: RawJobListing[] = listingRows.map((row) =>
    mapRawJobListing(row, shiftsByJobId.get(row.id) ?? [], historyByJobId.get(row.id) ?? [])
  );

  const {
    jobs: canonicalJobs,
    expiredHiddenCount,
    mergedDuplicatesCount,
  } = deduplicateAndFilterJobs(rawJobs);

  const anchorPoint = filter?.anchorPointPromise
    ? resolvedAnchorPoint
    : mapAnchorPointFromRow(profileRows[0]);
  const distanceOrigin =
    filter?.origin ?? (anchorPoint ? { lat: anchorPoint.lat, lng: anchorPoint.lng } : null);

  const companyById = new Map(allCompanies.map((company) => [company.id, company]));
  const items: MapJobItem[] = [];

  for (const job of canonicalJobs) {
    const company = companyById.get(job.companyId);
    if (!company) {
      continue;
    }

    const distanceKm = distanceOrigin
      ? haversineDistanceKm(distanceOrigin.lat, distanceOrigin.lng, company.lat, company.lng)
      : null;

    if (
      distanceKm !== null &&
      filter?.radiusKm !== undefined &&
      filter.radiusKm > 0 &&
      distanceKm > filter.radiusKm
    ) {
      continue;
    }
    if (filter?.minWage !== undefined && job.hourlyWageVnd < filter.minWage) {
      continue;
    }
    if (
      filter?.minTrust !== undefined &&
      filter.minTrust > 0 &&
      (company.reviewCount === 0 || company.trustScore < filter.minTrust)
    ) {
      continue;
    }
    if (filter?.status && job.status !== filter.status) {
      continue;
    }
    if (
      filter?.periods &&
      filter.periods.length > 0 &&
      !job.shifts.some((shift) => filter.periods!.includes(shift.period))
    ) {
      continue;
    }
    if (filter?.search && !matchesSearchQuery(job, company, filter.search)) {
      continue;
    }

    const scheduleMatch = computeJobScheduleMatch(job.shifts, busySchedule);
    if (filter?.onlyMatchingSchedule && !scheduleMatch.isMatch) {
      continue;
    }

    items.push({
      job,
      company,
      distanceKm,
      matchPercent: scheduleMatch.matchPercent,
    });
  }

  items.sort((a, b) => {
    if (b.matchPercent !== a.matchPercent) {
      return b.matchPercent - a.matchPercent;
    }
    return (a.distanceKm ?? Number.POSITIVE_INFINITY) - (b.distanceKm ?? Number.POSITIVE_INFINITY);
  });

  return {
    items,
    anchorPoint,
    dedupeStats: {
      expiredHiddenCount,
      mergedDuplicatesCount,
    },
    busySchedule,
    syncedAt: new Date().toISOString(),
  };
}

export async function getJobDetailById(
  userId: string,
  jobId: string
): Promise<JobDetailPayload | null> {
  if (!uuidSchema.safeParse(jobId).success) {
    return null;
  }

  const db = getDb();
  const [targetRow] = await withDbRetry(() =>
    db.select().from(jobListings).where(eq(jobListings.id, jobId)).limit(1)
  );

  if (!targetRow) {
    return null;
  }

  const [
    siblingRows,
    shiftRows,
    historyRows,
    allCompanies,
    busySchedule,
    companyPosts,
    existingApplication,
    anchorZonesList,
  ] = await Promise.all([
    withDbRetry(() =>
      db.select().from(jobListings).where(eq(jobListings.dedupeKey, targetRow.dedupeKey))
    ),
    withDbRetry(() => db.select().from(jobShifts).where(eq(jobShifts.jobId, targetRow.id))),
    withDbRetry(() =>
      db.select().from(jobEditHistory).where(eq(jobEditHistory.jobId, targetRow.id))
    ),
    loadCompaniesWithPhotos(db),
    getBusyScheduleByUserId(userId),
    getCommunityPostsByCompanyId(userId, targetRow.companyId),
    getExistingApplicationForJob(userId, targetRow.id),
    getAnchorZones(),
  ]);

  const company = allCompanies.find((item) => item.id === targetRow.companyId);
  if (!company) {
    return null;
  }

  const job = buildCanonicalJobDetail(targetRow, siblingRows, shiftRows, historyRows);
  const scheduleMatch = computeJobScheduleMatch(job.shifts, busySchedule);

  return {
    job,
    company,
    shifts: job.shifts,
    scheduleMatch,
    companyPosts,
    existingApplication,
    allCompanies,
    anchorZones: anchorZonesList,
  };
}

export async function getJobApplyDataById(
  userId: string,
  jobId: string
): Promise<JobApplyPayload | null> {
  if (!uuidSchema.safeParse(jobId).success) {
    return null;
  }

  const db = getDb();
  const [targetRow] = await withDbRetry(() =>
    db.select().from(jobListings).where(eq(jobListings.id, jobId)).limit(1)
  );

  if (!targetRow) {
    return null;
  }

  const [
    siblingRows,
    shiftRows,
    historyRows,
    companyRows,
    photoRows,
    busySchedule,
    existingApplication,
  ] = await Promise.all([
    withDbRetry(() =>
      db.select().from(jobListings).where(eq(jobListings.dedupeKey, targetRow.dedupeKey))
    ),
    withDbRetry(() => db.select().from(jobShifts).where(eq(jobShifts.jobId, targetRow.id))),
    withDbRetry(() =>
      db.select().from(jobEditHistory).where(eq(jobEditHistory.jobId, targetRow.id))
    ),
    withDbRetry(() =>
      db.select().from(companies).where(eq(companies.id, targetRow.companyId)).limit(1)
    ),
    withDbRetry(() =>
      db
        .select()
        .from(companyPhotos)
        .where(eq(companyPhotos.companyId, targetRow.companyId))
        .orderBy(asc(companyPhotos.sortOrder))
    ),
    getBusyScheduleByUserId(userId),
    getExistingApplicationForJob(userId, targetRow.id),
  ]);

  const companyRow = companyRows[0];
  if (!companyRow) {
    return null;
  }

  const company = mapCompanyRow(companyRow, photoRows);
  const job = buildCanonicalJobDetail(targetRow, siblingRows, shiftRows, historyRows);
  const scheduleMatch = computeJobScheduleMatch(job.shifts, busySchedule);

  return {
    job,
    company,
    shifts: job.shifts,
    scheduleMatch,
    existingApplication,
  };
}
