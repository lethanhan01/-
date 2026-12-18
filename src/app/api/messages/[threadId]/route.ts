import { type NextRequest, NextResponse } from 'next/server';
import { uuidSchema } from '@/domain/schemas';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '@/server/dal/errors';
import { getThreadMessagesForUser } from '@/server/dal/messages';

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ threadId: string }> }
) {
  let userId: string;
  let threadId: string;
  try {
    const [resolvedParams, user] = await Promise.all([
      context.params,
      requireAuth({ mode: 'throw', verification: 'claims' }),
    ]);
    threadId = resolvedParams.threadId;
    userId = user.id;
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }

  const parsedThreadId = uuidSchema.safeParse(threadId);
  if (!parsedThreadId.success) {
    return NextResponse.json({ error: 'Invalid threadId' }, { status: 400 });
  }

  const rawAfter = request.nextUrl.searchParams.get('after');
  let afterIso: string | undefined;
  if (rawAfter !== null && rawAfter.trim() !== '') {
    const trimmed = rawAfter.trim();
    if (!ISO_TIMESTAMP_RE.test(trimmed) || Number.isNaN(Date.parse(trimmed))) {
      return NextResponse.json({ error: 'Invalid after timestamp' }, { status: 400 });
    }
    afterIso = trimmed;
  }

  try {
    const [, messages] = await Promise.all([
      requireOnboardedUser({ mode: 'throw', verification: 'claims' }),
      getThreadMessagesForUser(userId, parsedThreadId.data, afterIso),
    ]);
    return NextResponse.json({ messages }, { status: 200 });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message || 'Forbidden' }, { status: 403 });
    }
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: 'Thread not found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Failed to load messages' }, { status: 500 });
  }
}
