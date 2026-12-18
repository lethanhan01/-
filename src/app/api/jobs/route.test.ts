import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockRequireAuth, mockRequireOnboardedUser, mockGetFilteredJobsForUser } = vi.hoisted(
  () => ({
    mockRequireAuth: vi.fn(),
    mockRequireOnboardedUser: vi.fn(),
    mockGetFilteredJobsForUser: vi.fn(),
  })
);

vi.mock('@/server/dal/auth', () => ({
  requireAuth: mockRequireAuth,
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
    mockRequireAuth.mockResolvedValue({ id: USER_ID });
  });

  it('returns 401 when unauthenticated', async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError());

    const request = new NextRequest('http://localhost:3000/api/jobs');
    const response = await GET(request);

    expect(response.status).toBe(401);
    expect(mockRequireAuth).toHaveBeenCalledWith({ mode: 'throw', verification: 'claims' });
    expect(mockGetFilteredJobsForUser).not.toHaveBeenCalled();
  });

  it('returns 403 when schedule setup is not completed', async () => {
    mockRequireOnboardedUser.mockRejectedValue(new ForbiddenError('SCHEDULE_SETUP_REQUIRED'));
    mockGetFilteredJobsForUser.mockResolvedValue({
      items: [],
      anchorZone: null,
      dedupeStats: { expiredHiddenCount: 0, mergedDuplicatesCount: 0 },
      busySchedule: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
      syncedAt: '2026-03-01T10:00:00.000Z',
    });

    const request = new NextRequest('http://localhost:3000/api/jobs');
    const response = await GET(request);

    expect(response.status).toBe(403);
    expect(mockRequireOnboardedUser).toHaveBeenCalledWith({
      mode: 'throw',
      verification: 'claims',
    });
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

  it('forwards paired lat/lng query params as filter.origin and rejects unpaired coordinates with 400', async () => {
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
      dedupeStats: { expiredHiddenCount: 0, mergedDuplicatesCount: 0 },
      busySchedule: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
      syncedAt: '2026-03-01T10:00:00.000Z',
    });

    const badReq = new NextRequest('http://localhost:3000/api/jobs?lat=21.0368');
    const badRes = await GET(badReq);
    expect(badRes.status).toBe(400);
    expect(mockGetFilteredJobsForUser).not.toHaveBeenCalled();

    const whitespaceReq = new NextRequest('http://localhost:3000/api/jobs?lat=%20&lng=105.7825');
    const whitespaceRes = await GET(whitespaceReq);
    expect(whitespaceRes.status).toBe(400);
    expect(mockGetFilteredJobsForUser).not.toHaveBeenCalled();

    const okReq = new NextRequest(
      'http://localhost:3000/api/jobs?lat=21.0368&lng=105.7825&radiusKm=5'
    );
    const okRes = await GET(okReq);
    expect(okRes.status).toBe(200);
    expect(mockGetFilteredJobsForUser).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        origin: { lat: 21.0368, lng: 105.7825 },
        radiusKm: 5,
      })
    );
  });

  it('returns 200 with anchorZone: null when database has no anchor zones', async () => {
    mockRequireOnboardedUser.mockResolvedValue({
      user: { id: USER_ID },
      profile: { id: USER_ID, scheduleSetupCompleted: true },
    });
    mockGetFilteredJobsForUser.mockResolvedValue({
      items: [],
      anchorZone: null,
      dedupeStats: { expiredHiddenCount: 0, mergedDuplicatesCount: 0 },
      busySchedule: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
      syncedAt: '2026-03-01T10:00:00.000Z',
    });

    const response = await GET(new NextRequest('http://localhost:3000/api/jobs'));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      items: [],
      anchorZone: null,
      dedupeStats: { expiredHiddenCount: 0, mergedDuplicatesCount: 0 },
      syncedAt: '2026-03-01T10:00:00.000Z',
    });
  });
});
