'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { busyScheduleSchema, updateProfileSchema } from '@/domain/schemas';
import type { StudentProfile } from '@/domain/types';
import { requireOnboardedUser } from '@/server/dal/auth';
import { NotFoundError } from '@/server/dal/errors';
import { getDb } from '@/server/db';
import { profiles, studentBusyBlocks, type ProfileRow } from '@/server/db/schema';
import type { ActionResult } from './types';
import { mapActionError, validationErrorResult } from './validation';

function mapProfileRow(row: ProfileRow): StudentProfile {
  return {
    id: row.id,
    fullName: row.fullName,
    university: row.university,
    major: row.major,
    yearLabel: row.yearLabel,
    phone: row.phone,
    email: row.email,
    skills: row.skills ?? [],
    bio: row.bio,
    reputationPoints: row.reputationPoints,
    verifiedStudent: row.verifiedStudent,
    anchorZoneId: row.anchorZoneId,
    scheduleSetupCompleted: row.scheduleSetupCompleted,
  };
}

export async function updateProfileAction(input: unknown): Promise<ActionResult<StudentProfile>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw' });
    const parsed = updateProfileSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const updateValues: Partial<typeof profiles.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.fullName !== undefined) {
      updateValues.fullName = parsed.data.fullName;
    }
    if (parsed.data.university !== undefined) {
      updateValues.university = parsed.data.university;
    }
    if (parsed.data.major !== undefined) {
      updateValues.major = parsed.data.major;
    }
    if (parsed.data.yearLabel !== undefined) {
      updateValues.yearLabel = parsed.data.yearLabel;
    }
    if (parsed.data.phone !== undefined) {
      updateValues.phone = parsed.data.phone;
    }
    if (parsed.data.skills !== undefined) {
      updateValues.skills = parsed.data.skills;
    }
    if (parsed.data.bio !== undefined) {
      updateValues.bio = parsed.data.bio;
    }
    if (parsed.data.anchorZoneId !== undefined) {
      updateValues.anchorZoneId = parsed.data.anchorZoneId;
    }

    const db = getDb();
    const [updated] = await db
      .update(profiles)
      .set(updateValues)
      .where(eq(profiles.id, user.id))
      .returning();

    if (!updated) {
      throw new NotFoundError('Không tìm thấy hồ sơ sinh viên.');
    }

    revalidatePath('/profile');
    revalidatePath('/jobs');
    revalidatePath('/');

    return {
      ok: true,
      data: mapProfileRow(updated),
    };
  } catch (error) {
    return mapActionError(error, 'Không thể cập nhật hồ sơ. Vui lòng thử lại.');
  }
}

export async function saveBusyScheduleAction(
  input: unknown
): Promise<ActionResult<{ blockCount: number }>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw' });
    const parsed = busyScheduleSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.delete(studentBusyBlocks).where(eq(studentBusyBlocks.profileId, user.id));

      if (parsed.data.length > 0) {
        await tx.insert(studentBusyBlocks).values(
          parsed.data.map((block) => ({
            profileId: user.id,
            weekday: block.weekday,
            startMinute: block.startMinute,
            endMinute: block.endMinute,
          }))
        );
      }
    });

    revalidatePath('/profile');
    revalidatePath('/');

    return {
      ok: true,
      data: { blockCount: parsed.data.length },
    };
  } catch (error) {
    return mapActionError(error, 'Không thể cập nhật lịch bận. Vui lòng thử lại.');
  }
}
