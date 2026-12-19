import { type NextRequest, NextResponse } from 'next/server';
import { communityFeedQuerySchema } from '@/domain/schemas';
import { requireAuth } from '@/server/dal/auth';
import { getPaginatedCommunityPosts } from '@/server/dal/community';
import { UnauthorizedError } from '@/server/dal/errors';

function getOptionalParam(searchParams: URLSearchParams, key: string): string | undefined {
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

  const sp = request.nextUrl.searchParams;
  const parsed = communityFeedQuerySchema.safeParse({
    companyId: getOptionalParam(sp, 'companyId'),
    sort: getOptionalParam(sp, 'sort'),
    q: getOptionalParam(sp, 'q'),
    offset: getOptionalParam(sp, 'offset'),
    limit: getOptionalParam(sp, 'limit'),
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid community query parameters', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await getPaginatedCommunityPosts(userId, {
      ...(parsed.data.companyId ? { companyId: parsed.data.companyId } : {}),
      ...(parsed.data.sort ? { sort: parsed.data.sort } : {}),
      ...(parsed.data.q !== undefined ? { search: parsed.data.q } : {}),
      offset: parsed.data.offset,
      limit: parsed.data.limit,
    });
    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load community posts' }, { status: 500 });
  }
}
