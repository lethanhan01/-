import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const {
  mockRequireAuth,
  mockRequireOnboardedUser,
  mockGetOrCreateProfile,
  mockGetUnreadMessagesCount,
  mockGetFilteredJobsForUser,
  mockGetMessagesPageData,
  mockGetCommunityFeed,
  mockGetJobApplyDataById,
  mockGetJobDetailById,
  mockGetBusyScheduleByUserId,
  mockRedirect,
  mockNotFound,
} = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockRequireOnboardedUser: vi.fn(),
  mockGetOrCreateProfile: vi.fn(),
  mockGetUnreadMessagesCount: vi.fn(),
  mockGetFilteredJobsForUser: vi.fn(),
  mockGetMessagesPageData: vi.fn(),
  mockGetCommunityFeed: vi.fn(),
  mockGetJobApplyDataById: vi.fn(),
  mockGetJobDetailById: vi.fn(),
  mockGetBusyScheduleByUserId: vi.fn(),
  mockRedirect: vi.fn((path: string): never => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  mockNotFound: vi.fn((): never => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('next/navigation', () => ({
  redirect: (path: string) => mockRedirect(path),
  notFound: () => mockNotFound(),
}));

vi.mock('@/server/dal/auth', () => ({
  requireAuth: mockRequireAuth,
  requireOnboardedUser: mockRequireOnboardedUser,
  getOrCreateProfile: mockGetOrCreateProfile,
}));

vi.mock('@/server/dal/messages', () => ({
  getUnreadMessagesCount: mockGetUnreadMessagesCount,
  getMessagesPageData: mockGetMessagesPageData,
  getThreadsForUser: vi.fn(),
}));

vi.mock('@/server/dal/jobs', () => ({
  getFilteredJobsForUser: mockGetFilteredJobsForUser,
  getJobApplyDataById: mockGetJobApplyDataById,
  getJobDetailById: mockGetJobDetailById,
}));

vi.mock('@/server/dal/community', () => ({
  getCommunityFeed: mockGetCommunityFeed,
}));

vi.mock('@/server/dal/profile', () => ({
  getBusyScheduleByUserId: mockGetBusyScheduleByUserId,
  getUserActivityHistory: vi.fn(),
}));

vi.mock('@/components/Layout/AppLayout', () => ({
  AppLayout: vi.fn(() => null),
}));

vi.mock('@/features/jobs/JobsMapView', () => ({
  JobsMapView: vi.fn(() => null),
}));

vi.mock('@/features/messages/MessagesView', () => ({
  MessagesView: vi.fn(() => null),
}));

vi.mock('@/features/jobs/JobApplyView', () => ({
  JobApplyView: vi.fn(() => null),
}));

vi.mock('@/features/onboarding/ScheduleSetupView', () => ({
  ScheduleSetupView: vi.fn(() => null),
}));

import AppGroupLayout from './layout';
import JobsMapPage from './page';
import MessagesPage from './messages/page';
import JobApplyPage from './jobs/[jobId]/apply/page';
import ScheduleSetupPage from '../(onboarding)/schedule/setup/page';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const JOB_ID = '55555555-5555-4555-8555-555555555555';

const BASE_USER = {
  id: USER_ID,
  email: 'minhanh@hust.edu.vn',
  emailConfirmedAt: 'verified',
  userMetadata: {},
};

const BASE_PROFILE = {
  id: USER_ID,
  fullName: 'Minh Anh',
  university: 'Đại học Bách khoa Hà Nội',
  major: 'CNTT',
  yearLabel: 'Năm 3',
  phone: '0912345678',
  email: 'minhanh@hust.edu.vn',
  skills: [],
  bio: '',
  reputationPoints: 20,
  verifiedStudent: true,
  anchorPoint: {
    label: 'Đại học Bách khoa Hà Nội',
    lat: 21.0056,
    lng: 105.8431,
  },
  scheduleSetupCompleted: true,
};

describe('1-RTT parallel route loading across (app) and /schedule/setup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue(BASE_USER);
  });

  it('AppGroupLayout dispatches getUnreadMessagesCount before requireOnboardedUser resolves and skips DB on auth redirect', async () => {
    let resolveOnboarded!: (value: {
      user: typeof BASE_USER;
      profile: typeof BASE_PROFILE;
    }) => void;
    const onboardedPromise = new Promise<{ user: typeof BASE_USER; profile: typeof BASE_PROFILE }>(
      (resolve) => {
        resolveOnboarded = resolve;
      }
    );

    mockRequireOnboardedUser.mockReturnValue(onboardedPromise);
    mockGetUnreadMessagesCount.mockResolvedValue(3);

    const layoutPromise = AppGroupLayout({ children: null });
    await Promise.resolve();

    expect(mockRequireAuth).toHaveBeenCalledWith({ mode: 'redirect' });
    expect(mockGetUnreadMessagesCount).toHaveBeenCalledWith(USER_ID);

    resolveOnboarded({ user: BASE_USER, profile: BASE_PROFILE });
    await layoutPromise;

    vi.clearAllMocks();
    mockRequireAuth.mockRejectedValue(new Error('NEXT_REDIRECT:/login'));

    await expect(AppGroupLayout({ children: null })).rejects.toThrow('NEXT_REDIRECT:/login');
    expect(mockGetUnreadMessagesCount).not.toHaveBeenCalled();
  });

  it('JobsMapPage dispatches getFilteredJobsForUser with anchorPointPromise in parallel and handles onboarding redirect cleanly', async () => {
    let rejectOnboarded!: (err: Error) => void;
    const onboardedPromise = new Promise<never>((_resolve, reject) => {
      rejectOnboarded = reject;
    });

    mockRequireOnboardedUser.mockReturnValue(onboardedPromise);
    mockGetFilteredJobsForUser.mockImplementation(
      async (
        _userId: string,
        filter?: {
          anchorPointPromise?: Promise<{ label: string; lat: number; lng: number } | null>;
        }
      ) => {
        const anchorPoint = (await filter?.anchorPointPromise) ?? null;
        return {
          items: [],
          anchorPoint,
          dedupeStats: { expiredHiddenCount: 0, mergedDuplicatesCount: 0 },
          busySchedule: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
          syncedAt: '2026-04-15T10:00:00.000Z',
        };
      }
    );

    const pagePromise = JobsMapPage({ searchParams: Promise.resolve({}) });
    await Promise.resolve();
    await Promise.resolve();

    expect(mockGetFilteredJobsForUser).toHaveBeenCalledTimes(1);
    const passedFilter = mockGetFilteredJobsForUser.mock.calls[0]?.[1] as {
      radiusKm?: number;
      anchorPointPromise?: Promise<{ label: string; lat: number; lng: number } | null>;
    };
    expect(passedFilter.radiusKm).toBe(10);
    expect(passedFilter.anchorPointPromise).toBeInstanceOf(Promise);

    rejectOnboarded(new Error('NEXT_REDIRECT:/schedule/setup'));

    await expect(pagePromise).rejects.toThrow('NEXT_REDIRECT:/schedule/setup');
  });

  it('MessagesPage calls getMessagesPageData in parallel with requireOnboardedUser and never calls getCommunityFeed', async () => {
    let resolveOnboarded!: (value: {
      user: typeof BASE_USER;
      profile: typeof BASE_PROFILE;
    }) => void;
    const onboardedPromise = new Promise<{ user: typeof BASE_USER; profile: typeof BASE_PROFILE }>(
      (resolve) => {
        resolveOnboarded = resolve;
      }
    );

    mockRequireOnboardedUser.mockReturnValue(onboardedPromise);
    mockGetMessagesPageData.mockResolvedValue({
      threads: [],
      unreadTotal: 0,
      contextJobIdByCompanyId: {},
      companies: [],
      posts: [],
    });

    const pagePromise = MessagesPage({ searchParams: Promise.resolve({}) });
    await Promise.resolve();
    await Promise.resolve();

    expect(mockGetMessagesPageData).toHaveBeenCalledWith(USER_ID);
    expect(mockGetCommunityFeed).not.toHaveBeenCalled();

    resolveOnboarded({ user: BASE_USER, profile: BASE_PROFILE });
    await pagePromise;
  });

  it('JobApplyPage calls slim getJobApplyDataById in parallel with requireOnboardedUser and never calls getJobDetailById', async () => {
    let resolveOnboarded!: (value: {
      user: typeof BASE_USER;
      profile: typeof BASE_PROFILE;
    }) => void;
    const onboardedPromise = new Promise<{ user: typeof BASE_USER; profile: typeof BASE_PROFILE }>(
      (resolve) => {
        resolveOnboarded = resolve;
      }
    );

    mockRequireOnboardedUser.mockReturnValue(onboardedPromise);
    mockGetJobApplyDataById.mockResolvedValue({
      job: { id: JOB_ID },
      company: { id: 'c1' },
      shifts: [],
      scheduleMatch: {
        isMatch: true,
        matchPercent: 100,
        matchingShifts: [],
        conflictingShifts: [],
      },
      existingApplication: null,
    });

    const pagePromise = JobApplyPage({ params: Promise.resolve({ jobId: JOB_ID }) });
    await Promise.resolve();
    await Promise.resolve();

    expect(mockGetJobApplyDataById).toHaveBeenCalledWith(USER_ID, JOB_ID);
    expect(mockGetJobDetailById).not.toHaveBeenCalled();

    resolveOnboarded({ user: BASE_USER, profile: BASE_PROFILE });
    await pagePromise;
  });

  it('ScheduleSetupPage fetches profile and busy schedule in parallel and redirects when onboarding is already done', async () => {
    let resolveProfile!: (value: typeof BASE_PROFILE) => void;
    const profilePromise = new Promise<typeof BASE_PROFILE>((resolve) => {
      resolveProfile = resolve;
    });

    mockGetOrCreateProfile.mockReturnValue(profilePromise);
    mockGetBusyScheduleByUserId.mockResolvedValue({
      mon: [],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    });

    const pagePromise = ScheduleSetupPage();
    await Promise.resolve();

    expect(mockGetOrCreateProfile).toHaveBeenCalledWith(BASE_USER);
    expect(mockGetBusyScheduleByUserId).toHaveBeenCalledWith(USER_ID);

    resolveProfile({ ...BASE_PROFILE, scheduleSetupCompleted: true });
    await expect(pagePromise).rejects.toThrow('NEXT_REDIRECT:/');
  });
});
