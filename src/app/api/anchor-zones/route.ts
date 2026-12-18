import { NextResponse } from 'next/server';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { ForbiddenError, UnauthorizedError } from '@/server/dal/errors';
import { getAnchorZones } from '@/server/dal/profile';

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
    const [, anchorZones] = await Promise.all([
      requireOnboardedUser({ mode: 'throw', verification: 'claims' }),
      getAnchorZones(),
    ]);
    return NextResponse.json({ anchorZones }, { status: 200 });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message || 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Failed to load anchor zones' }, { status: 500 });
  }
}
