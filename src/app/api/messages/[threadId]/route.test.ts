import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockRequireAuth, mockRequireOnboardedUser, mockGetThreadMessagesForUser } = vi.hoisted(
  () => ({
    mockRequireAuth: vi.fn(),
    mockRequireOnboardedUser: vi.fn(),
    mockGetThreadMessagesForUser: vi.fn(),
  })
);

vi.mock('@/server/dal/auth', () => ({
  requireAuth: mockRequireAuth,
  requireOnboardedUser: mockRequireOnboardedUser,
}));

vi.mock('@/server/dal/messages', () => ({
  getThreadMessagesForUser: mockGetThreadMessagesForUser,
}));

import { ForbiddenError, NotFoundError, UnauthorizedError } from '@/server/dal/errors';
import { GET } from './route';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const THREAD_ID = '77777777-7777-4777-8777-777777777777';

describe('GET /api/messages/[threadId]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({ id: USER_ID });
  });

  it('returns 401 when unauthenticated', async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError());

    const request = new NextRequest(`http://localhost:3000/api/messages/${THREAD_ID}`);
    const response = await GET(request, { params: Promise.resolve({ threadId: THREAD_ID }) });

    expect(response.status).toBe(401);
    expect(mockRequireAuth).toHaveBeenCalledWith({ mode: 'throw', verification: 'claims' });
    expect(mockGetThreadMessagesForUser).not.toHaveBeenCalled();
  });

  it('returns 400 when threadId is not a valid UUID', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });

    const request = new NextRequest('http://localhost:3000/api/messages/not-a-uuid');
    const response = await GET(request, { params: Promise.resolve({ threadId: 'not-a-uuid' }) });

    expect(response.status).toBe(400);
    expect(mockGetThreadMessagesForUser).not.toHaveBeenCalled();
  });

  it('returns 400 when after query param is not a valid ISO timestamp', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });

    const request = new NextRequest(
      `http://localhost:3000/api/messages/${THREAD_ID}?after=not-a-date`
    );
    const response = await GET(request, { params: Promise.resolve({ threadId: THREAD_ID }) });

    expect(response.status).toBe(400);
    expect(mockGetThreadMessagesForUser).not.toHaveBeenCalled();
  });

  it('returns 403 when user is not a participant of the thread', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });
    mockGetThreadMessagesForUser.mockRejectedValue(
      new ForbiddenError('You are not a participant in this thread')
    );

    const request = new NextRequest(`http://localhost:3000/api/messages/${THREAD_ID}`);
    const response = await GET(request, { params: Promise.resolve({ threadId: THREAD_ID }) });

    expect(response.status).toBe(403);
  });

  it('returns 404 when thread does not exist', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });
    mockGetThreadMessagesForUser.mockRejectedValue(new NotFoundError('Chat thread not found'));

    const request = new NextRequest(`http://localhost:3000/api/messages/${THREAD_ID}`);
    const response = await GET(request, { params: Promise.resolve({ threadId: THREAD_ID }) });

    expect(response.status).toBe(404);
  });

  it('returns 200 with messages after the cursor', async () => {
    const afterIso = '2026-03-01T10:00:00.000Z';
    const messages = [
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        sender: 'peer' as const,
        senderId: '22222222-2222-4222-8222-222222222222',
        text: 'Ca tối làm từ 18h đến 22h nhé bạn.',
        sentAt: '2026-03-01T10:05:00.000Z',
      },
    ];
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });
    mockGetThreadMessagesForUser.mockResolvedValue(messages);

    const request = new NextRequest(
      `http://localhost:3000/api/messages/${THREAD_ID}?after=${encodeURIComponent(afterIso)}`
    );
    const response = await GET(request, { params: Promise.resolve({ threadId: THREAD_ID }) });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mockRequireOnboardedUser).not.toHaveBeenCalled();
    expect(mockGetThreadMessagesForUser).toHaveBeenCalledWith(USER_ID, THREAD_ID, afterIso);
    await expect(response.json()).resolves.toEqual({ messages });
  });
});
