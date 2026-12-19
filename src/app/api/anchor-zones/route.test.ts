import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockRequireAuth, mockRequireOnboardedUser, mockGetAnchorZones } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockRequireOnboardedUser: vi.fn(),
  mockGetAnchorZones: vi.fn(),
}));

vi.mock('@/server/dal/auth', () => ({
  requireAuth: mockRequireAuth,
  requireOnboardedUser: mockRequireOnboardedUser,
}));

vi.mock('@/server/dal/profile', () => ({
  getAnchorZones: mockGetAnchorZones,
}));

import { UnauthorizedError } from '@/server/dal/errors';
import { GET } from './route';

const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('GET /api/anchor-zones', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({ id: USER_ID });
  });

  it('returns 401 when unauthenticated', async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError());

    const response = await GET();
    expect(response.status).toBe(401);
    expect(mockRequireAuth).toHaveBeenCalledWith({ mode: 'throw', verification: 'claims' });
    expect(mockGetAnchorZones).not.toHaveBeenCalled();
  });

  it('returns 200 with Cache-Control header and skips profile DB lookup via requireOnboardedUser', async () => {
    const dbZones = [
      { id: 'zone-bach-khoa-hn', label: 'Đại học Bách khoa Hà Nội', lat: 21.0056, lng: 105.8431 },
    ];
    mockGetAnchorZones.mockResolvedValueOnce(dbZones);

    const populatedRes = await GET();
    expect(populatedRes.status).toBe(200);
    expect(mockRequireOnboardedUser).not.toHaveBeenCalled();
    expect(populatedRes.headers.get('Cache-Control')).toBe(
      'private, max-age=3600, stale-while-revalidate=86400'
    );
    await expect(populatedRes.json()).resolves.toEqual({ anchorZones: dbZones });

    mockGetAnchorZones.mockResolvedValueOnce([]);
    const emptyRes = await GET();
    expect(emptyRes.status).toBe(200);
    await expect(emptyRes.json()).resolves.toEqual({ anchorZones: [] });
  });

  it('returns 500 when loading anchor zones fails', async () => {
    mockGetAnchorZones.mockRejectedValue(new Error('DB connection failed'));

    const response = await GET();
    expect(response.status).toBe(500);
  });
});
