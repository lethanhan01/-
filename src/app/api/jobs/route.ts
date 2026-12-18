import { type NextRequest, NextResponse } from 'next/server';
import { jobsFilterQuerySchema } from '@/domain/schemas';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { ForbiddenError, UnauthorizedError } from '@/server/dal/errors';
import { getFilteredJobsForUser, type JobsFilterInput } from '@/server/dal/jobs';

function getOptionalSearchParam(searchParams: URLSearchParams, key: string): string | undefined {
  const value = searchParams.get(key);
  if (value === null || value.trim() === '') {
    return undefined;
  }
  return value;
}

export async function GET(request: NextRequest) {
  let userId: string;
  try {
    const user = await requireAuth({ mode: 'throw', verification: 'claims' });
    userId = user.id;
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }

  const searchParams = request.nextUrl.searchParams;
  const rawPeriods = searchParams.getAll('periods').filter((entry) => entry.trim() !== '');
  const parsedQuery = jobsFilterQuerySchema.safeParse({
    q: searchParams.get('q') ?? undefined,
    zoneId: getOptionalSearchParam(searchParams, 'zoneId'),
    lat: getOptionalSearchParam(searchParams, 'lat'),
    lng: getOptionalSearchParam(searchParams, 'lng'),
    radiusKm: searchParams.get('radiusKm') ?? undefined,
    minWage: searchParams.get('minWage') ?? undefined,
    minTrust: searchParams.get('minTrust') ?? undefined,
    periods: rawPeriods.length > 0 ? rawPeriods : undefined,
    onlyMatch: searchParams.get('onlyMatch') ?? undefined,
    status: getOptionalSearchParam(searchParams, 'status'),
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      {
        error: 'Invalid filter query parameters',
        details: parsedQuery.error.flatten(),
      },
      { status: 400 }
    );
  }

  const onboardedPromise = requireOnboardedUser({ mode: 'throw', verification: 'claims' });
  const filter: JobsFilterInput = {
    ...(parsedQuery.data.q !== undefined ? { search: parsedQuery.data.q } : {}),
    ...(parsedQuery.data.zoneId !== undefined
      ? { zoneId: parsedQuery.data.zoneId }
      : {
          anchorZoneIdPromise: onboardedPromise.then(
            ({ profile }) => profile.anchorZoneId ?? null,
            () => null
          ),
        }),
    ...(parsedQuery.data.lat !== undefined && parsedQuery.data.lng !== undefined
      ? { origin: { lat: parsedQuery.data.lat, lng: parsedQuery.data.lng } }
      : {}),
    ...(parsedQuery.data.radiusKm !== undefined ? { radiusKm: parsedQuery.data.radiusKm } : {}),
    ...(parsedQuery.data.minWage !== undefined ? { minWage: parsedQuery.data.minWage } : {}),
    ...(parsedQuery.data.minTrust !== undefined ? { minTrust: parsedQuery.data.minTrust } : {}),
    ...(parsedQuery.data.periods !== undefined ? { periods: parsedQuery.data.periods } : {}),
    ...(parsedQuery.data.onlyMatch !== undefined
      ? { onlyMatchingSchedule: parsedQuery.data.onlyMatch }
      : {}),
    ...(parsedQuery.data.status !== undefined ? { status: parsedQuery.data.status } : {}),
  };

  try {
    const [, result] = await Promise.all([
      onboardedPromise,
      getFilteredJobsForUser(userId, filter),
    ]);
    return NextResponse.json(
      {
        items: result.items,
        anchorZone: result.anchorZone,
        dedupeStats: result.dedupeStats,
        syncedAt: result.syncedAt,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message || 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Failed to load filtered jobs' }, { status: 500 });
  }
}
