import 'server-only';

import { and, asc, eq, gt, gte, inArray, lte, type SQL } from 'drizzle-orm';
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
  CompanySummary,
  DedupeStats,
  JobShift,
  JobStatus,
  MapJobItem,
  MapJobSummary,
  RawJobListing,
  RawJobSummary,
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
import {
  type CompanySummaryRow,
  getCachedCompanyDirectory,
  getCommunityPostsByCompanyId,
  mapCompanyRow,
  mapCompanySummaryRow,
} from './community';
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
  allCompanies: CompanySummary[];
  anchorZones: StudentAnchorZone[];
}

export interface JobApplyPayload {
  job: CanonicalJob;
  company: Company;
  shifts: JobShift[];
  scheduleMatch: JobScheduleMatch;
  existingApplication: ApplicationRecord | null;
}

type SlimJobListingRow = Pick<
  JobListingRow,
  | 'id'
  | 'dedupeKey'
  | 'companyId'
  | 'title'
  | 'hourlyWageVnd'
  | 'payCycle'
  | 'sourceName'
  | 'status'
  | 'postedAt'
  | 'updatedAt'
  | 'expiresAt'
>;

type SiblingJobRow = Pick<JobListingRow, 'id' | 'sourceName' | 'expiresAt'>;

export function computeGeoBoundingBox(
  lat: number,
  lng: number,
  radiusKm: number
): { minLat: number; maxLat: number; minLng: number; maxLng: number } {
  const safeRadiusKm = Math.max(0, radiusKm) * 1.02;
  const deltaLat = safeRadiusKm / 110.574;
  const cosLat = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  const deltaLng = safeRadiusKm / (111.32 * cosLat);

  return {
    minLat: Math.max(-90, lat - deltaLat),
    maxLat: Math.min(90, lat + deltaLat),
    minLng: Math.max(-180, lng - deltaLng),
    maxLng: Math.min(180, lng + deltaLng),
  };
}

function normalizeSearchToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function mapShiftRows(shifts: JobShiftRow[]): JobShift[] {
  return shifts.map((shift) => ({
    id: shift.id,
    label: shift.label,
    days: shift.days,
    startHour: shift.startHour,
    endHour: shift.endHour,
    period: shift.period,
  }));
}

function mapRawJobSummary(row: SlimJobListingRow, shifts: JobShift[] = []): RawJobSummary {
  return {
    id: row.id,
    dedupeKey: row.dedupeKey,
    companyId: row.companyId,
    title: row.title,
    hourlyWageVnd: row.hourlyWageVnd,
    payCycle: row.payCycle,
    shifts,
    sourceName: row.sourceName,
    status: row.status,
    postedAt: row.postedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

function mapRawJobListing(
  row: JobListingRow,
  shifts: JobShiftRow[],
  history: JobEditHistoryRow[]
): RawJobListing {
  return {
    ...mapRawJobSummary(row, mapShiftRows(shifts)),
    description: row.description,
    contractTerms: {
      hasWrittenContract: row.hasWrittenContract,
      depositRequired: row.depositRequired,
      holdIdCard: row.holdIdCard,
      probationNote: row.probationNote,
    },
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
  siblingRows: SiblingJobRow[],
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

function matchesSearchQuery(
  job: MapJobSummary,
  company: CompanySummary,
  rawQuery: string
): boolean {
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
  // shortcut: SQL bounding-box + in-memory Haversine/dedupe up to ~5k active jobs, move to PostGIS geography index above 10k active listings
  const db = getDb();
  const now = new Date();
  const nowMs = now.getTime();
  const hasValidUserId = uuidSchema.safeParse(userId).success;
  const shouldQueryProfile = !filter?.anchorPointPromise && hasValidUserId;
  const safeAnchorPointPromise = filter?.anchorPointPromise
    ? filter.anchorPointPromise.catch(() => null)
    : Promise.resolve(null);

  const conditions: SQL[] = [gt(jobListings.expiresAt, now)];
  if (filter?.minTrust !== undefined && filter.minTrust > 0) {
    conditions.push(gt(companies.reviewCount, 0), gte(companies.trustScore, filter.minTrust));
  }
  if (filter?.origin && filter?.radiusKm !== undefined && filter.radiusKm > 0) {
    const box = computeGeoBoundingBox(filter.origin.lat, filter.origin.lng, filter.radiusKm);
    conditions.push(
      gte(companies.lat, box.minLat),
      lte(companies.lat, box.maxLat),
      gte(companies.lng, box.minLng),
      lte(companies.lng, box.maxLng)
    );
  }

  const [profileRows, resolvedAnchorPoint, busySchedule, joinedRows] = await Promise.all([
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
    withDbRetry(() =>
      db
        .select({
          job: {
            id: jobListings.id,
            dedupeKey: jobListings.dedupeKey,
            companyId: jobListings.companyId,
            title: jobListings.title,
            hourlyWageVnd: jobListings.hourlyWageVnd,
            payCycle: jobListings.payCycle,
            sourceName: jobListings.sourceName,
            status: jobListings.status,
            postedAt: jobListings.postedAt,
            updatedAt: jobListings.updatedAt,
            expiresAt: jobListings.expiresAt,
          },
          company: {
            id: companies.id,
            name: companies.name,
            category: companies.category,
            address: companies.address,
            district: companies.district,
            lat: companies.lat,
            lng: companies.lng,
            trustScore: companies.trustScore,
            reviewCount: companies.reviewCount,
            mapVerified: companies.mapVerified,
            businessLicenseCode: companies.businessLicenseCode,
            businessLicenseVerified: companies.businessLicenseVerified,
            warningFlag: companies.warningFlag,
          },
        })
        .from(jobListings)
        .innerJoin(companies, eq(jobListings.companyId, companies.id))
        .where(and(...conditions))
    ),
  ]);

  const companyById = new Map<string, CompanySummary>();
  const rawSummaries: RawJobSummary[] = [];

  for (const entry of joinedRows as Array<{ job: SlimJobListingRow; company: CompanySummaryRow }>) {
    if (!companyById.has(entry.company.id)) {
      companyById.set(entry.company.id, mapCompanySummaryRow(entry.company));
    }
    rawSummaries.push(mapRawJobSummary(entry.job));
  }

  const {
    jobs: canonicalJobs,
    expiredHiddenCount,
    mergedDuplicatesCount,
  } = deduplicateAndFilterJobs(rawSummaries, nowMs);

  const anchorPoint = filter?.anchorPointPromise
    ? resolvedAnchorPoint
    : mapAnchorPointFromRow(profileRows[0]);
  const distanceOrigin =
    filter?.origin ?? (anchorPoint ? { lat: anchorPoint.lat, lng: anchorPoint.lng } : null);

  const candidates: Array<{
    job: MapJobSummary;
    company: CompanySummary;
    distanceKm: number | null;
  }> = [];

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
    if (filter?.search && !matchesSearchQuery(job, company, filter.search)) {
      continue;
    }

    candidates.push({ job, company, distanceKm });
  }

  const shiftRows =
    candidates.length > 0
      ? await withDbRetry(() =>
          db
            .select()
            .from(jobShifts)
            .where(
              inArray(
                jobShifts.jobId,
                candidates.map((c) => c.job.id)
              )
            )
        )
      : [];

  const shiftsByJobId = new Map<string, JobShiftRow[]>();
  for (const shift of shiftRows) {
    const existing = shiftsByJobId.get(shift.jobId);
    if (existing) {
      existing.push(shift);
    } else {
      shiftsByJobId.set(shift.jobId, [shift]);
    }
  }

  const items: MapJobItem[] = [];

  for (const candidate of candidates) {
    const shifts = mapShiftRows(shiftsByJobId.get(candidate.job.id) ?? []);
    const hydratedJob: MapJobSummary = { ...candidate.job, shifts };

    if (
      filter?.periods &&
      filter.periods.length > 0 &&
      !shifts.some((shift) => filter.periods!.includes(shift.period))
    ) {
      continue;
    }

    const scheduleMatch = computeJobScheduleMatch(shifts, busySchedule);
    if (filter?.onlyMatchingSchedule && !scheduleMatch.isMatch) {
      continue;
    }

    items.push({
      job: hydratedJob,
      company: candidate.company,
      distanceKm: candidate.distanceKm,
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
    syncedAt: now.toISOString(),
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
  const [
    targetRows,
    shiftRows,
    historyRows,
    busySchedule,
    existingApplication,
    allCompanies,
    anchorZonesList,
  ] = await Promise.all([
    withDbRetry(() => db.select().from(jobListings).where(eq(jobListings.id, jobId)).limit(1)),
    withDbRetry(() => db.select().from(jobShifts).where(eq(jobShifts.jobId, jobId))),
    withDbRetry(() => db.select().from(jobEditHistory).where(eq(jobEditHistory.jobId, jobId))),
    getBusyScheduleByUserId(userId),
    getExistingApplicationForJob(userId, jobId),
    getCachedCompanyDirectory(),
    getAnchorZones(),
  ]);

  const targetRow = targetRows[0];
  if (!targetRow) {
    return null;
  }

  const [companyRows, photoRows, siblingRows, companyPosts] = await Promise.all([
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
    withDbRetry(() =>
      db
        .select({
          id: jobListings.id,
          sourceName: jobListings.sourceName,
          expiresAt: jobListings.expiresAt,
        })
        .from(jobListings)
        .where(eq(jobListings.dedupeKey, targetRow.dedupeKey))
    ),
    getCommunityPostsByCompanyId(userId, targetRow.companyId),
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
  const [targetRows, shiftRows, historyRows, busySchedule, existingApplication] = await Promise.all(
    [
      withDbRetry(() => db.select().from(jobListings).where(eq(jobListings.id, jobId)).limit(1)),
      withDbRetry(() => db.select().from(jobShifts).where(eq(jobShifts.jobId, jobId))),
      withDbRetry(() => db.select().from(jobEditHistory).where(eq(jobEditHistory.jobId, jobId))),
      getBusyScheduleByUserId(userId),
      getExistingApplicationForJob(userId, jobId),
    ]
  );

  const targetRow = targetRows[0];
  if (!targetRow) {
    return null;
  }

  const [companyRows, photoRows, siblingRows] = await Promise.all([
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
    withDbRetry(() =>
      db
        .select({
          id: jobListings.id,
          sourceName: jobListings.sourceName,
          expiresAt: jobListings.expiresAt,
        })
        .from(jobListings)
        .where(eq(jobListings.dedupeKey, targetRow.dedupeKey))
    ),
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
