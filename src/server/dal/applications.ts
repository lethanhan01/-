import 'server-only';

import { and, desc, eq } from 'drizzle-orm';
import { uuidSchema } from '@/domain/schemas';
import type { ApplicationRecord } from '@/domain/types';
import { getDb } from '@/server/db';
import { withDbRetry } from '@/server/db/retry';
import { applications, companies, jobListings, type ApplicationRow } from '@/server/db/schema';

interface ApplicationJoinedRow {
  application: ApplicationRow;
  jobTitle: string | null;
  companyName: string | null;
}

function mapApplicationRow(row: ApplicationJoinedRow): ApplicationRecord {
  return {
    id: row.application.id,
    jobId: row.application.jobId,
    companyId: row.application.companyId,
    jobTitle: row.jobTitle ?? 'Vị trí tuyển dụng',
    companyName: row.companyName ?? 'Doanh nghiệp',
    selectedShiftIds: row.application.selectedShiftIds ?? [],
    selectedShiftLabels: row.application.selectedShiftLabels ?? [],
    applicantName: row.application.applicantName,
    university: row.application.university,
    phone: row.application.phone,
    email: row.application.email,
    introNote: row.application.introNote,
    attachmentPath: row.application.attachmentPath ?? null,
    attachmentName: row.application.attachmentName ?? null,
    confirmedTerms: row.application.confirmedTerms,
    submittedAt: row.application.submittedAt.toISOString(),
    status: row.application.status,
  };
}

export async function getUserApplications(userId: string): Promise<ApplicationRecord[]> {
  if (!uuidSchema.safeParse(userId).success) {
    return [];
  }

  const db = getDb();
  const rows = await withDbRetry(() =>
    db
      .select({
        application: applications,
        jobTitle: jobListings.title,
        companyName: companies.name,
      })
      .from(applications)
      .leftJoin(jobListings, eq(applications.jobId, jobListings.id))
      .leftJoin(companies, eq(applications.companyId, companies.id))
      .where(eq(applications.applicantId, userId))
      .orderBy(desc(applications.submittedAt))
  );

  return rows.map(mapApplicationRow);
}

export async function getExistingApplicationForJob(
  userId: string,
  jobId: string
): Promise<ApplicationRecord | null> {
  if (!uuidSchema.safeParse(userId).success || !uuidSchema.safeParse(jobId).success) {
    return null;
  }

  const db = getDb();
  const [row] = await withDbRetry(() =>
    db
      .select({
        application: applications,
        jobTitle: jobListings.title,
        companyName: companies.name,
      })
      .from(applications)
      .leftJoin(jobListings, eq(applications.jobId, jobListings.id))
      .leftJoin(companies, eq(applications.companyId, companies.id))
      .where(and(eq(applications.applicantId, userId), eq(applications.jobId, jobId)))
      .orderBy(desc(applications.submittedAt))
      .limit(1)
  );

  return row ? mapApplicationRow(row) : null;
}
