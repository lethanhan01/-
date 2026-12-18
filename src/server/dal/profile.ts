import 'server-only';

import { asc, eq } from 'drizzle-orm';
import { blocksToBusyMap, createEmptyBusyMap } from '@/domain/scheduleParser';
import { uuidSchema } from '@/domain/schemas';
import type {
  ApplicationRecord,
  BusyScheduleMap,
  CommunityPost,
  StudentAnchorZone,
} from '@/domain/types';
import { getDb } from '@/server/db';
import { withDbRetry } from '@/server/db/retry';
import { anchorZones, studentBusyBlocks } from '@/server/db/schema';
import { getUserApplications } from './applications';
import { getCommunityPostsByAuthorId } from './community';

export async function getBusyScheduleByUserId(userId: string): Promise<BusyScheduleMap> {
  if (!uuidSchema.safeParse(userId).success) {
    return createEmptyBusyMap();
  }

  const db = getDb();
  const rows = await withDbRetry(() =>
    db
      .select({
        weekday: studentBusyBlocks.weekday,
        startMinute: studentBusyBlocks.startMinute,
        endMinute: studentBusyBlocks.endMinute,
      })
      .from(studentBusyBlocks)
      .where(eq(studentBusyBlocks.profileId, userId))
  );

  return blocksToBusyMap(rows);
}

export async function getUserActivityHistory(userId: string): Promise<{
  applications: ApplicationRecord[];
  myPosts: CommunityPost[];
}> {
  if (!uuidSchema.safeParse(userId).success) {
    return { applications: [], myPosts: [] };
  }

  const [applications, myPosts] = await Promise.all([
    getUserApplications(userId),
    getCommunityPostsByAuthorId(userId),
  ]);

  return { applications, myPosts };
}

export async function getAnchorZones(): Promise<StudentAnchorZone[]> {
  const db = getDb();
  const rows = await withDbRetry(() =>
    db.select().from(anchorZones).orderBy(asc(anchorZones.label))
  );

  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    lat: row.lat,
    lng: row.lng,
  }));
}
