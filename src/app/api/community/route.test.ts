import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockRequireAuth, mockGetPaginatedCommunityPosts } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockGetPaginatedCommunityPosts: vi.fn(),
}));

vi.mock('@/server/dal/auth', () => ({
  requireAuth: mockRequireAuth,
}));

vi.mock('@/server/dal/community', () => ({
  getPaginatedCommunityPosts: mockGetPaginatedCommunityPosts,
}));

import { UnauthorizedError } from '@/server/dal/errors';
import { GET } from './route';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_ID = '44444444-4444-4444-8444-444444444444';

describe('GET /api/community', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({ id: USER_ID });
  });

  it('returns 401 when unauthenticated', async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError());
    const response = await GET(new NextRequest('http://localhost:3000/api/community'));
    expect(response.status).toBe(401);
    expect(mockGetPaginatedCommunityPosts).not.toHaveBeenCalled();
  });

  it('returns 400 on invalid query parameters', async () => {
    const badSort = await GET(new NextRequest('http://localhost:3000/api/community?sort=invalid'));
    expect(badSort.status).toBe(400);

    const badLimit = await GET(new NextRequest('http://localhost:3000/api/community?limit=99'));
    expect(badLimit.status).toBe(400);

    const badCompany = await GET(
      new NextRequest('http://localhost:3000/api/community?companyId=not-a-uuid')
    );
    expect(badCompany.status).toBe(400);
    expect(mockGetPaginatedCommunityPosts).not.toHaveBeenCalled();
  });

  it('returns 200 with paginated posts, hasMore, and private no-store cache header', async () => {
    mockGetPaginatedCommunityPosts.mockResolvedValue({ posts: [], hasMore: true });

    const response = await GET(
      new NextRequest(
        `http://localhost:3000/api/community?companyId=${COMPANY_ID}&sort=warnings&q=ca+toi&offset=20&limit=20`
      )
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mockGetPaginatedCommunityPosts).toHaveBeenCalledWith(USER_ID, {
      companyId: COMPANY_ID,
      sort: 'warnings',
      search: 'ca toi',
      offset: 20,
      limit: 20,
    });
    await expect(response.json()).resolves.toEqual({ posts: [], hasMore: true });
  });
});
