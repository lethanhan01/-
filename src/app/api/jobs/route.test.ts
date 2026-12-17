import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockRequireOnboardedUser, mockGetFilteredJobsForUser } = vi.hoisted(() => ({
  mockRequireOnboardedUser: vi.fn(),
  mockGetFilteredJobsForUser: vi.fn(),
}));

vi.mock('@/server/dal/auth', () => ({
  requireOnboardedUser: mockRequireOnboardedUser,
}));

vi.mock('@/server/dal/jobs', () => ({
  getFilteredJobsForUser: mockGetFilteredJobsForUser,
}));

import { ForbiddenError, UnauthorizedError } from '@/server/dal/errors';
import { GET } from './route';

const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('GET /api/jobs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mockRequireOnboardedUser.mockRejectedValue(new UnauthorizedError());

    const request = new NextRequest('http://localhost:3000/api/jobs');
    const response = await GET(request);

    expect(response.status).toBe(401);
    expect(mockGetFilteredJobsForUser).not.toHaveBeenCalled();
  });

  it('returns 403 when schedule setup is not completed', async () => {
    mockRequireOnboardedUser.mockRejectedValue(new ForbiddenError('SCHEDULE_SETUP_REQUIRED'));

    const request = new NextRequest('http://localhost:3000/api/jobs');
    const response = await GET(request);

    expect(response.status).toBe(403);
    expect(mockGetFilteredJobsForUser).not.toHaveBeenCalled();
  });

  it('returns 400 for invalid filter query parameters', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });

    const request = new NextRequest('http://localhost:3000/api/jobs?minTrust=99&radiusKm=abc');
    const response = await GET(request);

    expect(response.status).toBe(400);
    expect(mockGetFilteredJobsForUser).not.toHaveBeenCalled();
  });

  it('returns 200 with filtered jobs payload and forwards parsed filters', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });
    mockGetFilteredJobsForUser.mockResolvedValue({
      items: [],
      anchorZone: {
        id: 'zone-bach-khoa-hn',
        label: 'Đại học Bách khoa Hà Nội',
        lat: 21.0056,
        lng: 105.8431,
      },
      dedupeStats: {
        expiredHiddenCount: 1,
        mergedDuplicatesCount: 2,
      },
      busySchedule: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
      syncedAt: '2026-03-01T10:00:00.000Z',
    });

    const request = new NextRequest(
      'http://localhost:3000/api/jobs?q=barista&zoneId=zone-bach-khoa-hn&radiusKm=3.5&minWage=25000&minTrust=4&periods=evening,weekend&onlyMatch=true&status=urgent'
    );
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(mockGetFilteredJobsForUser).toHaveBeenCalledWith(USER_ID, {
      search: 'barista',
      zoneId: 'zone-bach-khoa-hn',
      radiusKm: 3.5,
      minWage: 25000,
      minTrust: 4,
      periods: ['evening', 'weekend'],
      onlyMatchingSchedule: true,
      status: 'urgent',
    });
    await expect(response.json()).resolves.toEqual({
      items: [],
      anchorZone: {
        id: 'zone-bach-khoa-hn',
        label: 'Đại học Bách khoa Hà Nội',
        lat: 21.0056,
        lng: 105.8431,
      },
      dedupeStats: {
        expiredHiddenCount: 1,
        mergedDuplicatesCount: 2,
      },
      syncedAt: '2026-03-01T10:00:00.000Z',
    });
  });
});
