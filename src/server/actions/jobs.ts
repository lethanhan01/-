'use server';

import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { PERIOD_TO_SHIFT } from '@/domain/constants';
import {
  shareTrustedJobSchema,
  submitApplicationSchema,
  submitScamReportSchema,
} from '@/domain/schemas';
import { requireOnboardedUser } from '@/server/dal/auth';
import { ForbiddenError, NotFoundError } from '@/server/dal/errors';
import { getDb } from '@/server/db';
import {
  anchorZones,
  applications,
  companies,
  jobEditHistory,
  jobListings,
  jobShifts,
  profiles,
  scamReports,
} from '@/server/db/schema';
import { assertOwnedStoragePath } from '@/server/supabase/storage';
import type { ActionResult } from './types';
import { mapActionError, validationErrorResult } from './validation';

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

function isUniqueViolationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { code?: unknown; cause?: { code?: unknown } };
  return err.code === '23505' || err.cause?.code === '23505';
}

function slugifyDedupeSegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function shareTrustedJobAction(
  input: unknown
): Promise<ActionResult<{ jobId: string; companyId: string }>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw' });
    const parsed = shareTrustedJobSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const uniquePeriods = Array.from(new Set(parsed.data.shiftPeriods));
    const db = getDb();

    const result = await db.transaction(async (tx) => {
      let resolvedCompanyId: string;

      if (parsed.data.companyId) {
        const [existingCompany] = await tx
          .select({ id: companies.id })
          .from(companies)
          .where(eq(companies.id, parsed.data.companyId))
          .limit(1);

        if (!existingCompany) {
          throw new NotFoundError('Không tìm thấy doanh nghiệp được chọn.');
        }
        resolvedCompanyId = existingCompany.id;
      } else {
        let matchedZone: { id: string; label: string; lat: number; lng: number } | undefined;
        if (parsed.data.zoneId) {
          [matchedZone] = await tx
            .select({
              id: anchorZones.id,
              label: anchorZones.label,
              lat: anchorZones.lat,
              lng: anchorZones.lng,
            })
            .from(anchorZones)
            .where(eq(anchorZones.id, parsed.data.zoneId))
            .limit(1);

          if (!matchedZone) {
            throw new NotFoundError('Không tìm thấy khu vực bản đồ được chọn.');
          }
        }

        const lat =
          parsed.data.lat !== undefined && Number.isFinite(parsed.data.lat)
            ? parsed.data.lat
            : matchedZone?.lat;
        const lng =
          parsed.data.lng !== undefined && Number.isFinite(parsed.data.lng)
            ? parsed.data.lng
            : matchedZone?.lng;

        if (lat === undefined || lng === undefined) {
          throw new ForbiddenError('Vui lòng chọn khu vực bản đồ hợp lệ từ hệ thống.');
        }

        const district = parsed.data.district ?? matchedZone?.label ?? 'Chưa cập nhật';

        const [createdCompany] = await tx
          .insert(companies)
          .values({
            name: parsed.data.newCompanyName!,
            category: parsed.data.newCompanyCategory ?? 'Dịch vụ sinh viên',
            address: parsed.data.address,
            district,
            lat,
            lng,
            trustScore: 0,
            reviewCount: 0,
            mapVerified: false,
          })
          .returning({ id: companies.id });

        resolvedCompanyId = createdCompany.id;
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + FOURTEEN_DAYS_MS);
      const dedupeKey = `${resolvedCompanyId}:${slugifyDedupeSegment(parsed.data.title) || 'job'}`;

      const [createdJob] = await tx
        .insert(jobListings)
        .values({
          dedupeKey,
          companyId: resolvedCompanyId,
          createdBy: user.id,
          title: parsed.data.title,
          hourlyWageVnd: parsed.data.hourlyWageVnd,
          payCycle: parsed.data.payCycle,
          description: parsed.data.description,
          hasWrittenContract: true,
          depositRequired: false,
          holdIdCard: false,
          probationNote:
            'Tin do sinh viên cộng đồng chia sẻ; xác nhận lại điều khoản khi phỏng vấn.',
          sourceName: parsed.data.sourceName,
          status: 'new',
          postedAt: now,
          updatedAt: now,
          expiresAt,
        })
        .returning({ id: jobListings.id });

      await tx.insert(jobShifts).values(
        uniquePeriods.map((period) => {
          const shiftTemplate = PERIOD_TO_SHIFT[period];
          return {
            jobId: createdJob.id,
            label: shiftTemplate.label,
            days: shiftTemplate.days,
            startHour: shiftTemplate.startHour,
            endHour: shiftTemplate.endHour,
            period,
          };
        })
      );

      await tx.insert(jobEditHistory).values({
        jobId: createdJob.id,
        editedAt: now,
        note: `Tin được sinh viên chia sẻ từ nguồn ${parsed.data.sourceName}.`,
      });

      await tx
        .update(profiles)
        .set({
          reputationPoints: sql`${profiles.reputationPoints} + 15`,
          updatedAt: now,
        })
        .where(eq(profiles.id, user.id));

      return {
        jobId: createdJob.id,
        companyId: resolvedCompanyId,
      };
    });

    revalidatePath('/');
    revalidatePath('/community');
    revalidatePath('/profile');

    return {
      ok: true,
      data: result,
    };
  } catch (error) {
    return mapActionError(error, 'Không thể chia sẻ tin tuyển dụng. Vui lòng thử lại.');
  }
}

export async function submitApplicationAction(
  input: unknown
): Promise<ActionResult<{ applicationId: string }>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw' });
    const parsed = submitApplicationSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    if (parsed.data.attachmentPath !== null) {
      try {
        assertOwnedStoragePath(user.id, parsed.data.attachmentPath);
      } catch {
        return {
          ok: false,
          error: 'Đường dẫn tệp CV không hợp lệ hoặc không thuộc quyền sở hữu của bạn.',
        };
      }
    }

    const uniqueShiftIds = Array.from(new Set(parsed.data.selectedShiftIds));
    const db = getDb();

    const applicationId = await db.transaction(async (tx) => {
      const [job] = await tx
        .select({
          id: jobListings.id,
          companyId: jobListings.companyId,
        })
        .from(jobListings)
        .where(eq(jobListings.id, parsed.data.jobId))
        .limit(1);

      if (!job) {
        throw new NotFoundError('Không tìm thấy tin tuyển dụng.');
      }

      const matchingShifts = await tx
        .select({
          id: jobShifts.id,
          label: jobShifts.label,
        })
        .from(jobShifts)
        .where(and(eq(jobShifts.jobId, job.id), inArray(jobShifts.id, uniqueShiftIds)));

      if (matchingShifts.length !== uniqueShiftIds.length) {
        throw new ForbiddenError('Một hoặc nhiều ca làm việc được chọn không thuộc công việc này.');
      }

      const [existingApplication] = await tx
        .select({ id: applications.id })
        .from(applications)
        .where(and(eq(applications.jobId, job.id), eq(applications.applicantId, user.id)))
        .limit(1);

      if (existingApplication) {
        throw new ForbiddenError('Bạn đã nộp hồ sơ cho công việc này trước đó.');
      }

      const shiftLabelById = new Map(matchingShifts.map((shift) => [shift.id, shift.label]));
      const selectedShiftLabels = uniqueShiftIds.map(
        (shiftId) => shiftLabelById.get(shiftId) ?? 'Ca làm việc'
      );

      let created: { id: string } | undefined;
      try {
        [created] = await tx
          .insert(applications)
          .values({
            jobId: job.id,
            companyId: job.companyId,
            applicantId: user.id,
            selectedShiftIds: uniqueShiftIds,
            selectedShiftLabels,
            applicantName: parsed.data.applicantName,
            university: parsed.data.university,
            phone: parsed.data.phone,
            email: parsed.data.email,
            introNote: parsed.data.introNote,
            attachmentPath: parsed.data.attachmentPath,
            attachmentName: parsed.data.attachmentPath ? parsed.data.attachmentName : null,
            confirmedTerms: parsed.data.confirmedTerms,
            status: 'submitted',
          })
          .returning({ id: applications.id });
      } catch (error) {
        if (isUniqueViolationError(error)) {
          throw new ForbiddenError('Bạn đã nộp hồ sơ cho công việc này trước đó.');
        }
        throw error;
      }

      return created.id;
    });

    revalidatePath(`/jobs/${parsed.data.jobId}`);
    revalidatePath('/profile');

    return {
      ok: true,
      data: { applicationId },
    };
  } catch (error) {
    return mapActionError(error, 'Không thể nộp hồ sơ ứng tuyển. Vui lòng thử lại.');
  }
}

export async function submitScamReportAction(
  input: unknown
): Promise<ActionResult<{ reportId: string }>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw' });
    const parsed = submitScamReportSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const db = getDb();
    const reportId = await db.transaction(async (tx) => {
      const [job] = await tx
        .select({ id: jobListings.id, companyId: jobListings.companyId })
        .from(jobListings)
        .where(eq(jobListings.id, parsed.data.jobId))
        .limit(1);

      if (!job) {
        throw new NotFoundError('Không tìm thấy tin tuyển dụng cần báo cáo.');
      }

      if (job.companyId !== parsed.data.companyId) {
        throw new ForbiddenError('Tin tuyển dụng không thuộc doanh nghiệp được báo cáo.');
      }

      const [company] = await tx
        .select({ id: companies.id, warningFlag: companies.warningFlag })
        .from(companies)
        .where(eq(companies.id, parsed.data.companyId))
        .limit(1);

      if (!company) {
        throw new NotFoundError('Không tìm thấy doanh nghiệp cần báo cáo.');
      }

      const [created] = await tx
        .insert(scamReports)
        .values({
          companyId: parsed.data.companyId,
          jobId: parsed.data.jobId,
          reporterId: user.id,
          reasons: parsed.data.reasons,
          details: parsed.data.details,
        })
        .returning({ id: scamReports.id });

      const now = new Date();
      if (company.warningFlag === null) {
        await tx
          .update(companies)
          .set({
            warningFlag: `Cảnh báo cộng đồng: ${parsed.data.reasons[0]}`,
            updatedAt: now,
          })
          .where(and(eq(companies.id, parsed.data.companyId), isNull(companies.warningFlag)));
      }

      await tx
        .update(profiles)
        .set({
          reputationPoints: sql`${profiles.reputationPoints} + 5`,
          updatedAt: now,
        })
        .where(eq(profiles.id, user.id));

      return created.id;
    });

    revalidatePath(`/jobs/${parsed.data.jobId}`);
    revalidatePath('/');
    revalidatePath('/community');
    revalidatePath('/profile');

    return {
      ok: true,
      data: { reportId },
    };
  } catch (error) {
    return mapActionError(error, 'Không thể gửi báo cáo vi phạm. Vui lòng thử lại.');
  }
}
