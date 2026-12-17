import { NextResponse } from 'next/server';
import { requireOnboardedUser } from '@/server/dal/auth';
import { ForbiddenError, UnauthorizedError } from '@/server/dal/errors';
import { getAnchorZones } from '@/server/dal/profile';

export async function GET() {
  try {
    await requireOnboardedUser({ mode: 'throw' });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message || 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }

  try {
    const anchorZones = await getAnchorZones();
    return NextResponse.json({ anchorZones }, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Failed to load anchor zones' }, { status: 500 });
  }
}
