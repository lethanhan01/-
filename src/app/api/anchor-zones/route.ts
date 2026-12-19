import { NextResponse } from 'next/server';
import { requireAuth } from '@/server/dal/auth';
import { UnauthorizedError } from '@/server/dal/errors';
import { getAnchorZones } from '@/server/dal/profile';

const ANCHOR_ZONES_CACHE_CONTROL = 'private, max-age=3600, stale-while-revalidate=86400';

export async function GET() {
  try {
    await requireAuth({ mode: 'throw', verification: 'claims' });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }

  try {
    const anchorZones = await getAnchorZones();
    return NextResponse.json(
      { anchorZones },
      {
        status: 200,
        headers: {
          'Cache-Control': ANCHOR_ZONES_CACHE_CONTROL,
        },
      }
    );
  } catch {
    return NextResponse.json({ error: 'Failed to load anchor zones' }, { status: 500 });
  }
}
