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

import { ForbiddenError, UnauthorizedError } from '@/server/dal/errors';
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

  it('returns 403 when schedule setup is incomplete', async () => {
    mockRequireOnboardedUser.mockRejectedValue(new ForbiddenError('SCHEDULE_SETUP_REQUIRED'));
    mockGetAnchorZones.mockResolvedValue([]);

    const response = await GET();
    expect(response.status).toBe(403);
    expect(mockRequireOnboardedUser).toHaveBeenCalledWith({
      mode: 'throw',
      verification: 'claims',
    });
  });

  it('returns 200 with DB anchor zones or empty array when DB has none', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });

    const dbZones = [
      { id: 'zone-bach-khoa-hn', label: 'Đại học Bách khoa Hà Nội', lat: 21.0056, lng: 105.8431 },
    ];
    mockGetAnchorZones.mockResolvedValueOnce(dbZones);

    const populatedRes = await GET();
    expect(populatedRes.status).toBe(200);
    await expect(populatedRes.json()).resolves.toEqual({ anchorZones: dbZones });

    mockGetAnchorZones.mockResolvedValueOnce([]);
    const emptyRes = await GET();
    expect(emptyRes.status).toBe(200);
    await expect(emptyRes.json()).resolves.toEqual({ anchorZones: [] });
  });

  it('returns 500 when loading anchor zones fails', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });
    mockGetAnchorZones.mockRejectedValue(new Error('DB connection failed'));

    const response = await GET();
    expect(response.status).toBe(500);
  });
});
