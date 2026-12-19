import 'server-only';

import { asc, eq } from 'drizzle-orm';
import { cache } from 'react';
import { blocksToBusyMap, createEmptyBusyMap } from '@/domain/scheduleParser';
import { uuidSchema } from '@/domain/schemas';
import type {
  ApplicationRecord,
  BusyBlockInput,
  BusyScheduleMap,
  CommunityPost,
  StudentAnchorZone,
} from '@/domain/types';
import { CACHE_TAGS, createCachedLoader } from '@/server/cache/dataCache';
import { getDb } from '@/server/db';
import { withDbRetry } from '@/server/db/retry';
import { anchorZones, studentBusyBlocks } from '@/server/db/schema';
import { getUserApplications } from './applications';
import { getCommunityPostsByAuthorId } from './community';

export const getBusyBlocksByUserId = cache(async (userId: string): Promise<BusyBlockInput[]> => {
  if (!uuidSchema.safeParse(userId).success) {
    return [];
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

  return rows.map((row) => ({
    weekday: row.weekday,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
  }));
});

export const getBusyScheduleByUserId = cache(async (userId: string): Promise<BusyScheduleMap> => {
  if (!uuidSchema.safeParse(userId).success) {
    return createEmptyBusyMap();
  }

  const blocks = await getBusyBlocksByUserId(userId);
  return blocksToBusyMap(blocks);
});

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

async function queryAnchorZonesUncached(): Promise<StudentAnchorZone[]> {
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

const loadCachedAnchorZones = createCachedLoader(queryAnchorZonesUncached, ['anchor-zones-v1'], {
  tags: [CACHE_TAGS.ANCHOR_ZONES],
  revalidate: 3600,
});

export const getAnchorZones = cache(async (): Promise<StudentAnchorZone[]> => {
  return loadCachedAnchorZones();
});
