import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anchorZones,
  applications,
  chatMessages,
  chatThreadReads,
  chatThreads,
  communityPosts,
  companies,
  companyPhotos,
  jobEditHistory,
  jobListings,
  jobShifts,
  postComments,
  postHelpfulVotes,
  profiles,
  studentBusyBlocks,
} from '@/server/db/schema';

const TEST_UNIVERSITY = 'Đại học Bách khoa Hà Nội';

vi.mock('server-only', () => ({}));

const mockRedirect = vi.fn((path: string): never => {
  throw new Error(`NEXT_REDIRECT:${path}`);
});
vi.mock('next/navigation', () => ({
  redirect: (path: string) => mockRedirect(path),
}));

const mockIsSupabaseConfigured = vi.fn(() => true);
vi.mock('@/lib/env', () => ({
  isSupabaseConfigured: () => mockIsSupabaseConfigured(),
}));

const mockGetUser = vi.fn();
const mockGetClaims = vi.fn();
vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
      getClaims: mockGetClaims,
    },
  })),
}));

const mockGetDb = vi.fn();
vi.mock('@/server/db', () => ({
  getDb: () => mockGetDb(),
}));

import { getExistingApplicationForJob, getUserApplications } from './applications';
import {
  getLiveSessionUser,
  getOrCreateProfile,
  getSessionUser,
  isVerifiedStudentEmail,
  requireAuth,
  requireOnboardedUser,
} from './auth';
import {
  getCommunityFeed,
  getPaginatedCommunityPosts,
  loadCompanyDirectory,
  recomputeCompanyTrustScore,
} from './community';
import { ForbiddenError, NotFoundError, UnauthorizedError } from './errors';
import {
  computeGeoBoundingBox,
  getFilteredJobsForUser,
  getJobApplyDataById,
  getJobDetailById,
} from './jobs';
import {
  canonicalizeParticipantPair,
  computeUnreadCount,
  getMessagesPageData,
  getThreadMessagesForUser,
  getThreadsForUser,
  getUnreadMessagesCount,
} from './messages';
import {
  getAnchorZones,
  getBusyBlocksByUserId,
  getBusyScheduleByUserId,
  getUserActivityHistory,
} from './profile';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const USER_OUTSIDER = '33333333-3333-4333-8333-333333333333';
const COMPANY_1 = '44444444-4444-4444-8444-444444444444';
const JOB_1 = '55555555-5555-4555-8555-555555555555';
const JOB_2 = '66666666-6666-4666-8666-666666666666';
const THREAD_1 = '77777777-7777-4777-8777-777777777777';
const POST_1 = '88888888-8888-4888-8888-888888888888';
const POST_2 = '99999999-9999-4999-8999-999999999999';
const POST_3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeJoinedListingRows(
  listings: Array<Record<string, unknown>>,
  companyList: Array<Record<string, unknown>>
) {
  const byId = new Map(companyList.map((c) => [c.id, c]));
  return listings
    .map((job) => {
      const company = byId.get(job.companyId);
      return company ? { job, company } : null;
    })
    .filter((entry): entry is { job: Record<string, unknown>; company: Record<string, unknown> } =>
      Boolean(entry)
    );
}

function makeSelectChain(rows: unknown[]) {
  const limited = {
    offset: vi.fn(() => Promise.resolve(rows)),
    then: (resolve: (value: unknown[]) => unknown, reject?: (err: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  };
  const chain: Record<string, unknown> = {
    where: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    groupBy: vi.fn(() => chain),
    // subquery alias used by window-function queries; exposes the same columns the DAL reads
    as: vi.fn(() => ({ id: chatMessages.id, rank: chatMessages.sentAt })),
    limit: vi.fn(() => limited),
    then: (resolve: (value: unknown[]) => unknown, reject?: (err: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject),
  };
  return chain;
}

describe('DAL errors', () => {
  it('constructs typed error subclasses with expected names', () => {
    const unauthorized = new UnauthorizedError();
    const forbidden = new ForbiddenError('SCHEDULE_SETUP_REQUIRED');
    const notFound = new NotFoundError('Thread missing');

    expect(unauthorized).toBeInstanceOf(Error);
    expect(unauthorized.name).toBe('UnauthorizedError');
    expect(forbidden).toBeInstanceOf(Error);
    expect(forbidden.name).toBe('ForbiddenError');
    expect(forbidden.message).toBe('SCHEDULE_SETUP_REQUIRED');
    expect(notFound).toBeInstanceOf(Error);
    expect(notFound.name).toBe('NotFoundError');
  });
});

describe('DAL auth (isVerifiedStudentEmail, getOrCreateProfile, requireAuth, requireOnboardedUser)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsSupabaseConfigured.mockReturnValue(true);
  });

  it('verifies .edu.vn + emailConfirmedAt semantics accurately', () => {
    expect(isVerifiedStudentEmail('minhanh@hust.edu.vn', '2026-04-15T10:00:00Z')).toBe(true);
    expect(isVerifiedStudentEmail('  STUDENT@SIS.HUST.EDU.VN ', '2026-04-15T10:00:00Z')).toBe(true);
    expect(isVerifiedStudentEmail('minhanh@hust.edu.vn', null)).toBe(false);
    expect(isVerifiedStudentEmail('student@gmail.com', '2026-04-15T10:00:00Z')).toBe(false);
  });

  it('creates profile idempotently with null anchor point without querying anchor_zones', async () => {
    const createdRow = {
      id: USER_A,
      fullName: 'Nguyễn Minh Anh',
      university: 'Chưa cập nhật',
      major: 'Khoa học máy tính',
      yearLabel: 'Năm 3',
      phone: '0912345678',
      email: 'minhanh@hust.edu.vn',
      skills: [],
      bio: '',
      reputationPoints: 0,
      verifiedStudent: true,
      scheduleSetupCompleted: false,
      anchorLabel: null,
      anchorLat: null,
      anchorLng: null,
      createdAt: new Date('2026-04-15T10:00:00Z'),
      updatedAt: new Date('2026-04-15T10:00:00Z'),
    };

    const queriedTables: unknown[] = [];
    const selectMock = vi
      .fn()
      .mockReturnValueOnce({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          return makeSelectChain([]);
        }),
      })
      .mockReturnValueOnce({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          return makeSelectChain([createdRow]);
        }),
      });

    const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn(() => ({ onConflictDoNothing }));
    const insertMock = vi.fn(() => ({ values }));

    mockGetDb.mockReturnValue({
      select: selectMock,
      insert: insertMock,
    });

    const profile = await getOrCreateProfile({
      id: USER_A,
      email: 'minhanh@hust.edu.vn',
      emailConfirmedAt: '2026-04-15T10:00:00Z',
      userMetadata: {
        full_name: 'Nguyễn Minh Anh',
        major: 'Khoa học máy tính',
        year_label: 'Năm 3',
        phone: '0912345678',
      },
    });

    expect(queriedTables).not.toContain(anchorZones);
    expect(insertMock).toHaveBeenCalledWith(profiles);
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        id: USER_A,
        fullName: 'Nguyễn Minh Anh',
        university: 'Chưa cập nhật',
        anchorLabel: null,
        anchorLat: null,
        anchorLng: null,
        verifiedStudent: true,
        scheduleSetupCompleted: false,
      })
    );
    expect(onConflictDoNothing).toHaveBeenCalledTimes(1);
    expect(profile.university).toBe('Chưa cập nhật');
    expect(profile.anchorPoint).toBeNull();
    expect(profile.verifiedStudent).toBe(true);
    expect(profile.scheduleSetupCompleted).toBe(false);
  });

  it('returns existing profile without inserting when already present', async () => {
    const existingRow = {
      id: USER_A,
      fullName: 'Nguyễn Minh Anh',
      university: TEST_UNIVERSITY,
      major: 'CNTT',
      yearLabel: 'Năm 3',
      phone: '0912345678',
      email: 'minhanh@hust.edu.vn',
      skills: ['Giao tiếp'],
      bio: 'SV Bách khoa',
      reputationPoints: 40,
      verifiedStudent: true,
      scheduleSetupCompleted: true,
      anchorLabel: 'KTX Bách Khoa',
      anchorLat: 21.0056,
      anchorLng: 105.8431,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const insertMock = vi.fn();
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({ from: vi.fn(() => makeSelectChain([existingRow])) })),
      insert: insertMock,
    });

    const profile = await getOrCreateProfile({
      id: USER_A,
      email: 'minhanh@hust.edu.vn',
      emailConfirmedAt: '2026-04-15T10:00:00Z',
      userMetadata: {},
    });

    expect(insertMock).not.toHaveBeenCalled();
    expect(profile.id).toBe(USER_A);
    expect(profile.reputationPoints).toBe(40);
  });

  it('parses JWT claims via getClaims() in getSessionUser without calling getUser() or trusting user_metadata.email_verified', async () => {
    mockGetClaims.mockResolvedValueOnce({
      data: {
        claims: {
          sub: USER_A,
          email: '  MinhAnh@HUST.EDU.VN ',
          user_metadata: { full_name: 'Minh Anh', email_verified: true },
        },
      },
      error: null,
    });

    const user = await getSessionUser();
    expect(user).toEqual({
      id: USER_A,
      email: 'minhanh@hust.edu.vn',
      emailConfirmedAt: null,
      userMetadata: { full_name: 'Minh Anh', email_verified: true },
    });
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
    expect(mockGetUser).not.toHaveBeenCalled();

    mockGetClaims.mockResolvedValueOnce({
      data: { claims: { sub: '   ', email: 'bad@hust.edu.vn' } },
      error: null,
    });
    await expect(getSessionUser()).resolves.toBeNull();

    mockGetClaims.mockResolvedValueOnce({
      data: null,
      error: new Error('invalid token'),
    });
    await expect(getSessionUser()).resolves.toBeNull();
  });

  it('uses getUser() live check in getLiveSessionUser and throw mode, and getClaims() in redirect mode or verification=claims', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    await expect(getLiveSessionUser()).resolves.toBeNull();
    expect(mockGetUser).toHaveBeenCalledTimes(1);
    expect(mockGetClaims).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    await expect(requireAuth({ mode: 'throw' })).rejects.toBeInstanceOf(UnauthorizedError);
    expect(mockGetUser).toHaveBeenCalledTimes(1);
    expect(mockGetClaims).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    await expect(requireAuth()).rejects.toThrow('NEXT_REDIRECT:/login');
    expect(mockRedirect).toHaveBeenCalledWith('/login');
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
    expect(mockGetUser).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockGetClaims.mockResolvedValue({
      data: {
        claims: {
          sub: USER_A,
          email: 'minhanh@hust.edu.vn',
          user_metadata: { email_verified: true },
        },
      },
      error: null,
    });

    const claimsAuthUser = await requireAuth({ mode: 'throw', verification: 'claims' });
    expect(claimsAuthUser.id).toBe(USER_A);
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('enforces scheduleSetupCompleted in requireOnboardedUser with live throw, claims throw, and claims redirect paths', async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: USER_A,
          email: 'minhanh@hust.edu.vn',
          email_confirmed_at: '2026-04-15T10:00:00Z',
          user_metadata: {},
        },
      },
      error: null,
    });
    mockGetClaims.mockResolvedValue({
      data: {
        claims: {
          sub: USER_A,
          email: 'minhanh@hust.edu.vn',
          user_metadata: { email_verified: true },
        },
      },
      error: null,
    });

    const unboardedRow = {
      id: USER_A,
      fullName: 'Minh Anh',
      university: TEST_UNIVERSITY,
      major: 'CNTT',
      yearLabel: 'Năm 2',
      phone: '0912345678',
      email: 'minhanh@hust.edu.vn',
      skills: [],
      bio: '',
      reputationPoints: 0,
      verifiedStudent: true,
      scheduleSetupCompleted: false,
      anchorLabel: null,
      anchorLat: null,
      anchorLng: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({ from: vi.fn(() => makeSelectChain([unboardedRow])) })),
    });

    await expect(requireOnboardedUser({ mode: 'throw' })).rejects.toMatchObject({
      name: 'ForbiddenError',
      message: 'SCHEDULE_SETUP_REQUIRED',
    });
    expect(mockGetUser).toHaveBeenCalledTimes(1);
    expect(mockGetClaims).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockGetClaims.mockResolvedValue({
      data: {
        claims: {
          sub: USER_A,
          email: 'minhanh@hust.edu.vn',
          user_metadata: { email_verified: true },
        },
      },
      error: null,
    });
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({ from: vi.fn(() => makeSelectChain([unboardedRow])) })),
    });

    await expect(
      requireOnboardedUser({ mode: 'throw', verification: 'claims' })
    ).rejects.toMatchObject({
      name: 'ForbiddenError',
      message: 'SCHEDULE_SETUP_REQUIRED',
    });
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
    expect(mockGetUser).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockGetClaims.mockResolvedValue({
      data: {
        claims: {
          sub: USER_A,
          email: 'minhanh@hust.edu.vn',
          user_metadata: { email_verified: true },
        },
      },
      error: null,
    });
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({ from: vi.fn(() => makeSelectChain([unboardedRow])) })),
    });

    await expect(requireOnboardedUser()).rejects.toThrow('NEXT_REDIRECT:/schedule/setup');
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
    expect(mockGetUser).not.toHaveBeenCalled();
  });
});

describe('DAL jobs (Review Focus #1: malformed UUID never touches Postgres)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null from getJobDetailById without calling getDb for malformed jobIds', async () => {
    await expect(getJobDetailById(USER_A, 'job-highlands-1')).resolves.toBeNull();
    await expect(getJobDetailById(USER_A, 'not-a-uuid')).resolves.toBeNull();
    await expect(getJobDetailById(USER_A, '')).resolves.toBeNull();
    expect(mockGetDb).not.toHaveBeenCalled();
  });

  it('filters, deduplicates, computes schedule match and sorts jobs by matchPercent DESC then distanceKm ASC', async () => {
    const future = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const past = new Date(Date.now() - 24 * 3600 * 1000);
    const now = new Date();

    const tableRows = new Map<unknown, unknown[]>([
      [
        profiles,
        [
          {
            id: USER_A,
            anchorLabel: 'KTX Bách Khoa',
            anchorLat: 21.0056,
            anchorLng: 105.8431,
          },
        ],
      ],
      [
        studentBusyBlocks,
        [
          {
            id: 'b1',
            profileId: USER_A,
            weekday: 'mon',
            startMinute: 8 * 60,
            endMinute: 12 * 60,
          },
        ],
      ],
      [
        companies,
        [
          {
            id: COMPANY_1,
            name: 'Highlands Bách Khoa',
            category: 'F&B',
            address: '1 Đại Cồ Việt',
            district: 'Hai Bà Trưng',
            lat: 21.006,
            lng: 105.8435,
            trustScore: 4.8,
            reviewCount: 12,
            mapVerified: true,
            businessLicenseCode: '0101234567',
            businessLicenseVerified: true,
            warningFlag: null,
            videoPreview: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      ],
      [companyPhotos, []],
      [
        jobListings,
        [
          {
            id: JOB_1,
            dedupeKey: 'highlands-barista',
            companyId: COMPANY_1,
            createdBy: null,
            title: 'Barista Part-time',
            hourlyWageVnd: 32000,
            payCycle: 'Theo tháng',
            description: 'Pha chế đồ uống',
            hasWrittenContract: true,
            depositRequired: false,
            holdIdCard: false,
            probationNote: 'Không thử việc không lương',
            sourceName: 'StudentVerified',
            status: 'urgent',
            postedAt: now,
            updatedAt: now,
            expiresAt: future,
          },
          {
            id: JOB_2,
            dedupeKey: 'highlands-expired',
            companyId: COMPANY_1,
            createdBy: null,
            title: 'Tin hết hạn',
            hourlyWageVnd: 40000,
            payCycle: 'Theo tháng',
            description: 'Đã hết hạn',
            hasWrittenContract: true,
            depositRequired: false,
            holdIdCard: false,
            probationNote: '',
            sourceName: 'OldSource',
            status: 'new',
            postedAt: past,
            updatedAt: past,
            expiresAt: past,
          },
        ],
      ],
      [
        jobShifts,
        [
          {
            id: 's1',
            jobId: JOB_1,
            label: 'Ca Sáng T2',
            days: ['mon'],
            startHour: 8,
            endHour: 12,
            period: 'morning',
          },
          {
            id: 's2',
            jobId: JOB_1,
            label: 'Ca Tối T2',
            days: ['mon'],
            startHour: 18,
            endHour: 22,
            period: 'evening',
          },
        ],
      ],
      [jobEditHistory, []],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) =>
          makeSelectChain(
            table === jobListings
              ? makeJoinedListingRows(
                  (tableRows.get(jobListings) as Array<Record<string, unknown>>) ?? [],
                  (tableRows.get(companies) as Array<Record<string, unknown>>) ?? []
                )
              : (tableRows.get(table) ?? [])
          )
        ),
      })),
    });

    const result = await getFilteredJobsForUser(USER_A, {
      minWage: 30000,
      minTrust: 4.5,
      onlyMatchingSchedule: true,
      periods: ['evening'],
      search: 'barista',
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].job.id).toBe(JOB_1);
    expect('description' in result.items[0].job).toBe(false);
    expect('editHistory' in result.items[0].job).toBe(false);
    expect('photos' in result.items[0].company).toBe(false);
    expect(result.items[0].matchPercent).toBe(50);
    expect(result.anchorPoint).toEqual({
      label: 'KTX Bách Khoa',
      lat: 21.0056,
      lng: 105.8431,
    });
  });

  it('returns anchorPoint: null and distanceKm: null when user has no configured anchor point, and excludes unreviewed companies when minTrust > 0', async () => {
    const now = new Date('2026-12-17T08:00:00.000Z');
    const future = new Date(Date.now() + 86_400_000 * 7);

    const tableRows = new Map<unknown, unknown[]>([
      [profiles, [{ id: USER_A, anchorLabel: null, anchorLat: null, anchorLng: null }]],
      [studentBusyBlocks, []],
      [
        companies,
        [
          {
            id: COMPANY_1,
            name: 'Quán Mới Chưa Review',
            category: 'F&B',
            address: '10 Tạ Quang Bửu',
            district: 'Hai Bà Trưng',
            lat: 21.0056,
            lng: 105.8431,
            trustScore: 0,
            reviewCount: 0,
            mapVerified: false,
            businessLicenseCode: null,
            businessLicenseVerified: false,
            warningFlag: null,
            videoPreview: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      ],
      [companyPhotos, []],
      [
        jobListings,
        [
          {
            id: JOB_1,
            dedupeKey: 'new-company-job',
            companyId: COMPANY_1,
            createdBy: null,
            title: 'Phục vụ mới',
            hourlyWageVnd: 30000,
            payCycle: 'Theo tháng',
            description: 'Mô tả việc làm',
            hasWrittenContract: true,
            depositRequired: false,
            holdIdCard: false,
            probationNote: '',
            sourceName: 'Sinh viên chia sẻ',
            status: 'new',
            postedAt: now,
            updatedAt: now,
            expiresAt: future,
          },
        ],
      ],
      [jobShifts, []],
      [jobEditHistory, []],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) =>
          makeSelectChain(
            table === jobListings
              ? makeJoinedListingRows(
                  (tableRows.get(jobListings) as Array<Record<string, unknown>>) ?? [],
                  (tableRows.get(companies) as Array<Record<string, unknown>>) ?? []
                )
              : (tableRows.get(table) ?? [])
          )
        ),
      })),
    });

    const unfiltered = await getFilteredJobsForUser(USER_A, { radiusKm: 5, minTrust: 0 });
    expect(unfiltered.anchorPoint).toBeNull();
    expect(unfiltered.items).toHaveLength(1);
    expect(unfiltered.items[0].distanceKm).toBeNull();

    const highTrust = await getFilteredJobsForUser(USER_A, { minTrust: 3.5 });
    expect(highTrust.items).toHaveLength(0);
  });

  it('uses custom filter.origin for distance calculation, radius filtering, and sorting while preserving anchorPoint', async () => {
    const now = new Date('2026-12-17T08:00:00.000Z');
    const future = new Date(Date.now() + 86_400_000 * 7);
    const COMPANY_2 = '44444444-4444-4444-8444-444444444445';

    const tableRows = new Map<unknown, unknown[]>([
      [
        profiles,
        [
          {
            id: USER_A,
            anchorLabel: 'KTX Bách Khoa',
            anchorLat: 21.0056,
            anchorLng: 105.8431,
          },
        ],
      ],
      [studentBusyBlocks, []],
      [
        companies,
        [
          {
            id: COMPANY_1,
            name: 'Highlands Bách Khoa',
            category: 'F&B',
            address: '1 Đại Cồ Việt',
            district: 'Hai Bà Trưng',
            lat: 21.0056,
            lng: 105.8431,
            trustScore: 4.8,
            reviewCount: 12,
            mapVerified: true,
            businessLicenseCode: '0101234567',
            businessLicenseVerified: true,
            warningFlag: null,
            videoPreview: null,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: COMPANY_2,
            name: 'The Coffee House Xuân Thủy',
            category: 'F&B',
            address: '122 Xuân Thủy',
            district: 'Cầu Giấy',
            lat: 21.0368,
            lng: 105.7825,
            trustScore: 4.6,
            reviewCount: 9,
            mapVerified: true,
            businessLicenseCode: '0109999999',
            businessLicenseVerified: true,
            warningFlag: null,
            videoPreview: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      ],
      [companyPhotos, []],
      [
        jobListings,
        [
          {
            id: JOB_1,
            dedupeKey: 'hust-job',
            companyId: COMPANY_1,
            createdBy: null,
            title: 'Barista Bách Khoa',
            hourlyWageVnd: 32000,
            payCycle: 'Theo tháng',
            description: 'Gần Bách Khoa',
            hasWrittenContract: true,
            depositRequired: false,
            holdIdCard: false,
            probationNote: '',
            sourceName: 'StudentVerified',
            status: 'new',
            postedAt: now,
            updatedAt: now,
            expiresAt: future,
          },
          {
            id: JOB_2,
            dedupeKey: 'cau-giay-job',
            companyId: COMPANY_2,
            createdBy: null,
            title: 'Barista Cầu Giấy',
            hourlyWageVnd: 32000,
            payCycle: 'Theo tháng',
            description: 'Gần Xuân Thủy',
            hasWrittenContract: true,
            depositRequired: false,
            holdIdCard: false,
            probationNote: '',
            sourceName: 'StudentVerified',
            status: 'new',
            postedAt: now,
            updatedAt: now,
            expiresAt: future,
          },
        ],
      ],
      [jobShifts, []],
      [jobEditHistory, []],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) =>
          makeSelectChain(
            table === jobListings
              ? makeJoinedListingRows(
                  (tableRows.get(jobListings) as Array<Record<string, unknown>>) ?? [],
                  (tableRows.get(companies) as Array<Record<string, unknown>>) ?? []
                )
              : (tableRows.get(table) ?? [])
          )
        ),
      })),
    });

    // Origin near Cau Giay (21.0368, 105.7825) with radius 2km should return only JOB_2 (~0 km)
    const filtered = await getFilteredJobsForUser(USER_A, {
      origin: { lat: 21.0368, lng: 105.7825 },
      radiusKm: 2,
    });

    expect(filtered.anchorPoint).toEqual({
      label: 'KTX Bách Khoa',
      lat: 21.0056,
      lng: 105.8431,
    });
    expect(filtered.items).toHaveLength(1);
    expect(filtered.items[0].job.id).toBe(JOB_2);
    expect(filtered.items[0].distanceKm).toBeLessThan(0.1);

    // Without radius limit, JOB_2 (closer to origin) should be sorted before JOB_1
    const allSorted = await getFilteredJobsForUser(USER_A, {
      origin: { lat: 21.0368, lng: 105.7825 },
    });
    expect(allSorted.items.map((item) => item.job.id)).toEqual([JOB_2, JOB_1]);
  });

  it('keeps boundary jobs (~9.98km inside 10km radius) in computeGeoBoundingBox and preserves duplicateCount/mergedSources across minWage filters', async () => {
    const origin = { lat: 21.0056, lng: 105.8431 };
    // ~9.98km due North (~0.08976 deg lat)
    const boundaryLat = origin.lat + 9.98 / 111.195;
    const box = computeGeoBoundingBox(origin.lat, origin.lng, 10);
    expect(boundaryLat).toBeGreaterThanOrEqual(box.minLat);
    expect(boundaryLat).toBeLessThanOrEqual(box.maxLat);

    const now = new Date('2026-12-17T08:00:00.000Z');
    const older = new Date('2026-12-16T08:00:00.000Z');
    const future = new Date(Date.now() + 86_400_000 * 7);

    const companyRow = {
      id: COMPANY_1,
      name: 'Highlands Rìa Bán Kính',
      category: 'F&B',
      address: 'Đông Anh',
      district: 'Đông Anh',
      lat: boundaryLat,
      lng: origin.lng,
      trustScore: 4.7,
      reviewCount: 5,
      mapVerified: true,
      businessLicenseCode: null,
      businessLicenseVerified: true,
      warningFlag: null,
    };

    const joinedRows = [
      {
        job: {
          id: JOB_1,
          dedupeKey: 'dup-wage-upgrade',
          companyId: COMPANY_1,
          title: 'Barista (Bản cũ 28k)',
          hourlyWageVnd: 28000,
          payCycle: 'Theo tháng',
          sourceName: 'Group SV',
          status: 'new' as const,
          postedAt: older,
          updatedAt: older,
          expiresAt: future,
        },
        company: companyRow,
      },
      {
        job: {
          id: JOB_2,
          dedupeKey: 'dup-wage-upgrade',
          companyId: COMPANY_1,
          title: 'Barista (Bản mới 32k)',
          hourlyWageVnd: 32000,
          payCycle: 'Theo tháng',
          sourceName: 'Fanpage Chính thức',
          status: 'urgent' as const,
          postedAt: older,
          updatedAt: now,
          expiresAt: future,
        },
        company: companyRow,
      },
    ];

    const queriedTables: unknown[] = [];
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          if (table === jobListings) {
            return makeSelectChain(joinedRows);
          }
          return makeSelectChain([]);
        }),
      })),
    });

    const res = await getFilteredJobsForUser(USER_A, {
      origin,
      radiusKm: 10,
      minWage: 30000,
      anchorPointPromise: Promise.resolve(null),
    });

    expect(res.items).toHaveLength(1);
    expect(res.items[0].job.id).toBe(JOB_2);
    expect(res.items[0].job.duplicateCount).toBe(2);
    expect(res.items[0].job.mergedSources).toEqual(
      expect.arrayContaining(['Group SV', 'Fanpage Chính thức'])
    );
    expect(queriedTables).not.toContain(companyPhotos);
    expect(queriedTables).not.toContain(jobEditHistory);
  });
});

describe('DAL messages (Review Focus #2 & #5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('orders participant UUIDs deterministically and rejects self-chat', () => {
    expect(canonicalizeParticipantPair(USER_B, USER_A)).toEqual({
      participantAId: USER_A,
      participantBId: USER_B,
    });
    expect(canonicalizeParticipantPair(USER_A, USER_B)).toEqual({
      participantAId: USER_A,
      participantBId: USER_B,
    });
    expect(() => canonicalizeParticipantPair(USER_A, USER_A)).toThrow();
    expect(() => canonicalizeParticipantPair('bad-id', USER_A)).toThrow();
  });

  it('throws NotFoundError for malformed threadId without querying DB', async () => {
    await expect(getThreadMessagesForUser(USER_A, 'thread-not-uuid')).rejects.toBeInstanceOf(
      NotFoundError
    );
    expect(mockGetDb).not.toHaveBeenCalled();
  });

  it('throws ForbiddenError when user is not a participant in the thread', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) =>
          table === chatThreads
            ? makeSelectChain([{ participantAId: USER_A, participantBId: USER_B, message: null }])
            : makeSelectChain([])
        ),
      })),
    });

    await expect(getThreadMessagesForUser(USER_OUTSIDER, THREAD_1)).rejects.toBeInstanceOf(
      ForbiddenError
    );
  });

  it('throws NotFoundError when the single LEFT JOIN query returns zero rows (thread does not exist)', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({ from: vi.fn(() => makeSelectChain([])) })),
    });

    await expect(getThreadMessagesForUser(USER_A, THREAD_1)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns [] (not 404) for a valid participant when the LEFT JOIN yields a null message after ?after cursor (Review Focus #4)', async () => {
    const selectMock = vi.fn(() => ({
      from: vi.fn(() =>
        makeSelectChain([{ participantAId: USER_A, participantBId: USER_B, message: null }])
      ),
    }));
    mockGetDb.mockReturnValue({ select: selectMock });

    await expect(
      getThreadMessagesForUser(USER_A, THREAD_1, '2026-04-15T10:05:00.000Z')
    ).resolves.toEqual([]);
    expect(selectMock).toHaveBeenCalledTimes(1);
  });

  it('returns mapped messages for an authorized participant using exactly one query', async () => {
    const t1 = new Date('2026-04-15T10:00:00Z');
    const t2 = new Date('2026-04-15T10:05:00Z');

    const selectMock = vi.fn(() => ({
      from: vi.fn(() =>
        makeSelectChain([
          {
            participantAId: USER_A,
            participantBId: USER_B,
            message: {
              id: 'm1',
              threadId: THREAD_1,
              senderId: USER_A,
              body: 'Chào bạn',
              profileCardSnapshot: null,
              sentAt: t1,
            },
          },
          {
            participantAId: USER_A,
            participantBId: USER_B,
            message: {
              id: 'm2',
              threadId: THREAD_1,
              senderId: USER_B,
              body: 'Mình từng làm ở đây',
              profileCardSnapshot: null,
              sentAt: t2,
            },
          },
        ])
      ),
    }));
    mockGetDb.mockReturnValue({ select: selectMock });

    const msgs = await getThreadMessagesForUser(USER_A, THREAD_1);
    expect(selectMock).toHaveBeenCalledTimes(1);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({ id: 'm1', sender: 'me', text: 'Chào bạn' });
    expect(msgs[1]).toMatchObject({ id: 'm2', sender: 'peer', text: 'Mình từng làm ở đây' });
  });

  it('computeUnreadCount counts only peer messages strictly after lastReadAt', () => {
    const messages = [
      { senderId: USER_B, sentAt: '2026-04-15T10:00:00Z' },
      { senderId: USER_A, sentAt: '2026-04-15T10:01:00Z' },
      { senderId: USER_B, sentAt: '2026-04-15T10:02:00Z' },
      { senderId: USER_B, sentAt: '2026-04-15T10:05:00Z' },
    ];

    expect(computeUnreadCount(messages, USER_A, null)).toBe(3);
    expect(computeUnreadCount(messages, USER_A, '2026-04-15T10:02:00Z')).toBe(1);
    expect(computeUnreadCount(messages, USER_A, '2026-04-15T10:05:00Z')).toBe(0);
  });
});

describe('DAL community (all 3 post types, helpfulByMe, malformed companyId, trust score recompute)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('preserves review, question, and warning posts, maps helpfulByMe, and ignores malformed companyId', async () => {
    const now = new Date('2026-04-15T12:00:00Z');
    const future = new Date(Date.now() + 86_400_000);

    const postRows = [
      {
        post: {
          id: POST_1,
          type: 'review' as const,
          companyId: COMPANY_1,
          authorId: USER_A,
          verifiedWorker: true,
          interviewedOnly: false,
          title: 'Review Highlands Bách Khoa',
          content: 'Môi trường tốt, trả lương đúng hạn',
          ratingSalaryTransparency: 5,
          ratingEnvironment: 5,
          ratingScheduleFlexibility: 4,
          ratingBenefits: 4,
          ratingJobQuality: 5,
          evidenceImages: [],
          helpfulCount: 3,
          createdAt: now,
        },
        authorName: 'Nguyễn Minh Anh',
        authorUniversity: TEST_UNIVERSITY,
        authorReputationPoints: 120,
      },
      {
        post: {
          id: POST_2,
          type: 'question' as const,
          companyId: null,
          authorId: USER_B,
          verifiedWorker: false,
          interviewedOnly: false,
          title: 'Hỏi về ca tối quanh Tạ Quang Bửu',
          content: 'Có quán nào cho đổi ca tuần thi không?',
          ratingSalaryTransparency: null,
          ratingEnvironment: null,
          ratingScheduleFlexibility: null,
          ratingBenefits: null,
          ratingJobQuality: null,
          evidenceImages: [],
          helpfulCount: 1,
          createdAt: now,
        },
        authorName: 'Trần Quốc Bảo',
        authorUniversity: TEST_UNIVERSITY,
        authorReputationPoints: 45,
      },
      {
        post: {
          id: POST_3,
          type: 'warning' as const,
          companyId: COMPANY_1,
          authorId: USER_B,
          verifiedWorker: false,
          interviewedOnly: true,
          title: 'Cảnh báo thu phí đồng phục',
          content: 'Yêu cầu đóng 500k trước khi nhận việc',
          ratingSalaryTransparency: null,
          ratingEnvironment: null,
          ratingScheduleFlexibility: null,
          ratingBenefits: null,
          ratingJobQuality: null,
          evidenceImages: [],
          helpfulCount: 8,
          createdAt: now,
        },
        authorName: 'Trần Quốc Bảo',
        authorUniversity: TEST_UNIVERSITY,
        authorReputationPoints: 45,
      },
    ];

    const tableRows = new Map<unknown, unknown[]>([
      [communityPosts, postRows],
      [postComments, []],
      [postHelpfulVotes, [{ postId: POST_1, userId: USER_A }]],
      [
        companies,
        [
          {
            id: COMPANY_1,
            name: 'Highlands Bách Khoa',
            category: 'F&B',
            address: '1 Đại Cồ Việt',
            district: 'Hai Bà Trưng',
            lat: 21.006,
            lng: 105.8435,
            trustScore: 4.6,
            reviewCount: 1,
            mapVerified: true,
            businessLicenseCode: null,
            businessLicenseVerified: true,
            warningFlag: null,
            videoPreview: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      ],
      [companyPhotos, []],
      [
        jobListings,
        [
          {
            id: JOB_1,
            companyId: COMPANY_1,
            updatedAt: now,
            expiresAt: future,
          },
        ],
      ],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => makeSelectChain(tableRows.get(table) ?? [])),
      })),
      selectDistinctOn: vi.fn(() => ({
        from: vi.fn((table: unknown) => makeSelectChain(tableRows.get(table) ?? [])),
      })),
    });

    const feed = await getCommunityFeed(USER_A, { companyId: 'not-a-valid-uuid' });

    expect(feed.hasMore).toBe(false);
    expect(feed.posts.map((p) => p.type)).toEqual(['review', 'question', 'warning']);
    expect(feed.posts.find((p) => p.id === POST_1)?.helpfulByMe).toBe(true);
    expect(feed.posts.find((p) => p.id === POST_2)?.helpfulByMe).toBe(false);
    expect(feed.jobIdByCompanyId[COMPANY_1]).toBe(JOB_1);
  });

  it('omits criteriaRatings when any of the 5 review rating columns is null', async () => {
    const now = new Date('2026-04-15T12:00:00Z');
    const postRows = [
      {
        post: {
          id: POST_1,
          type: 'review' as const,
          companyId: COMPANY_1,
          authorId: USER_A,
          verifiedWorker: true,
          interviewedOnly: false,
          title: 'Review thiếu rating benefits',
          content: 'Nội dung đánh giá có ratingBenefits = null',
          ratingSalaryTransparency: 5,
          ratingEnvironment: 4,
          ratingScheduleFlexibility: 4,
          ratingBenefits: null,
          ratingJobQuality: 5,
          evidenceImages: [],
          helpfulCount: 2,
          createdAt: now,
        },
        authorName: 'Nguyễn Minh Anh',
        authorUniversity: TEST_UNIVERSITY,
        authorReputationPoints: 120,
      },
      {
        post: {
          id: POST_2,
          type: 'review' as const,
          companyId: COMPANY_1,
          authorId: USER_B,
          verifiedWorker: true,
          interviewedOnly: false,
          title: 'Review thiếu rating jobQuality',
          content: 'Nội dung đánh giá có ratingJobQuality = null',
          ratingSalaryTransparency: 5,
          ratingEnvironment: 4,
          ratingScheduleFlexibility: 4,
          ratingBenefits: 4,
          ratingJobQuality: null,
          evidenceImages: [],
          helpfulCount: 1,
          createdAt: now,
        },
        authorName: 'Trần Quốc Bảo',
        authorUniversity: TEST_UNIVERSITY,
        authorReputationPoints: 45,
      },
    ];

    const tableRows = new Map<unknown, unknown[]>([
      [communityPosts, postRows],
      [postComments, []],
      [postHelpfulVotes, []],
      [companies, []],
      [companyPhotos, []],
      [jobListings, []],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => makeSelectChain(tableRows.get(table) ?? [])),
      })),
      selectDistinctOn: vi.fn(() => ({
        from: vi.fn((table: unknown) => makeSelectChain(tableRows.get(table) ?? [])),
      })),
    });

    const feed = await getCommunityFeed(USER_A);

    expect(feed.posts.find((p) => p.id === POST_1)?.criteriaRatings).toBeUndefined();
    expect(feed.posts.find((p) => p.id === POST_2)?.criteriaRatings).toBeUndefined();
  });

  it('getPaginatedCommunityPosts fetches limit+1 rows to compute hasMore, hydrates only the page, and never queries companyPhotos', async () => {
    const now = new Date('2026-04-15T12:00:00Z');
    const mkPost = (id: string, minute: number) => ({
      post: {
        id,
        type: 'question' as const,
        companyId: null,
        authorId: USER_B,
        verifiedWorker: false,
        interviewedOnly: false,
        title: `Bài ${id}`,
        content: 'Nội dung câu hỏi',
        ratingSalaryTransparency: null,
        ratingEnvironment: null,
        ratingScheduleFlexibility: null,
        ratingBenefits: null,
        ratingJobQuality: null,
        evidenceImages: [],
        helpfulCount: 0,
        createdAt: new Date(now.getTime() - minute * 60_000),
      },
      authorName: 'Trần Quốc Bảo',
      authorUniversity: TEST_UNIVERSITY,
      authorReputationPoints: 10,
    });

    const queriedTables: unknown[] = [];
    const commentWhereSpy = vi.fn();
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          if (table === communityPosts) {
            return makeSelectChain([mkPost(POST_1, 0), mkPost(POST_2, 1), mkPost(POST_3, 2)]);
          }
          const chain = makeSelectChain([]);
          if (table === postComments) {
            commentWhereSpy();
          }
          return chain;
        }),
      })),
    });

    const page = await getPaginatedCommunityPosts(USER_A, { limit: 2, offset: 0 });

    expect(page.hasMore).toBe(true);
    expect(page.posts.map((p) => p.id)).toEqual([POST_1, POST_2]);
    expect(commentWhereSpy).toHaveBeenCalledTimes(1);
    expect(queriedTables).not.toContain(companyPhotos);

    const lastPage = await getPaginatedCommunityPosts(USER_A, { limit: 3, offset: 0 });
    expect(lastPage.hasMore).toBe(false);
    expect(lastPage.posts).toHaveLength(3);
  });

  it('getPaginatedCommunityPosts pins an old focusPostId on page 1 when it is outside the current page, and ignores malformed focusPostId', async () => {
    const now = new Date('2026-04-15T12:00:00Z');
    const mkPost = (id: string) => ({
      post: {
        id,
        type: 'question' as const,
        companyId: null,
        authorId: USER_B,
        verifiedWorker: false,
        interviewedOnly: false,
        title: `Bài ${id}`,
        content: 'Nội dung',
        ratingSalaryTransparency: null,
        ratingEnvironment: null,
        ratingScheduleFlexibility: null,
        ratingBenefits: null,
        ratingJobQuality: null,
        evidenceImages: [],
        helpfulCount: 0,
        createdAt: now,
      },
      authorName: 'Trần Quốc Bảo',
      authorUniversity: TEST_UNIVERSITY,
      authorReputationPoints: 10,
    });

    let postQueries = 0;
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          if (table === communityPosts) {
            postQueries += 1;
            return makeSelectChain(postQueries === 1 ? [mkPost(POST_2)] : [mkPost(POST_1)]);
          }
          return makeSelectChain([]);
        }),
      })),
    });

    const pinned = await getPaginatedCommunityPosts(USER_A, {
      limit: 20,
      offset: 0,
      focusPostId: POST_1,
    });
    expect(pinned.posts.map((p) => p.id)).toEqual([POST_1, POST_2]);

    postQueries = 0;
    const notPinnedOnLaterPage = await getPaginatedCommunityPosts(USER_A, {
      limit: 20,
      offset: 20,
      focusPostId: POST_1,
    });
    expect(notPinnedOnLaterPage.posts.map((p) => p.id)).toEqual([POST_2]);

    postQueries = 0;
    const malformed = await getPaginatedCommunityPosts(USER_A, {
      limit: 20,
      offset: 0,
      focusPostId: 'not-a-uuid',
    });
    expect(malformed.posts.map((p) => p.id)).toEqual([POST_2]);
    expect(postQueries).toBe(1);
  });

  it('recomputes company trustScore and reviewCount via single SQL aggregate query', async () => {
    const whereUpdate = vi.fn().mockResolvedValue(undefined);
    const setUpdate = vi.fn(() => ({ where: whereUpdate }));
    const updateMock = vi.fn(() => ({ set: setUpdate }));

    const fakeTx = {
      select: vi.fn(() => ({
        from: vi.fn(() =>
          makeSelectChain([
            {
              reviewCount: 2,
              avgScore: 4.5,
            },
          ])
        ),
      })),
      update: updateMock,
    };

    await recomputeCompanyTrustScore(fakeTx as never, COMPANY_1);

    expect(updateMock).toHaveBeenCalledWith(companies);
    expect(setUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        trustScore: 4.5,
        reviewCount: 2,
      })
    );
  });
  it('resets trustScore and reviewCount to 0 when SQL aggregate returns count 0', async () => {
    const whereUpdate = vi.fn().mockResolvedValue(undefined);
    const setUpdate = vi.fn(() => ({ where: whereUpdate }));
    const updateMock = vi.fn(() => ({ set: setUpdate }));

    const fakeTx = {
      select: vi.fn(() => ({
        from: vi.fn(() => makeSelectChain([{ reviewCount: 0, avgScore: null }])),
      })),
      update: updateMock,
    };

    await recomputeCompanyTrustScore(fakeTx as never, COMPANY_1);

    expect(setUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        trustScore: 0,
        reviewCount: 0,
      })
    );
  });

  it('loadCompanyDirectory selects slim company summaries without querying companyPhotos', async () => {
    const queriedTables: unknown[] = [];
    const fakeDb = {
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          if (table === companies) {
            return makeSelectChain([
              {
                id: COMPANY_1,
                name: 'Highlands Bách Khoa',
                category: 'F&B',
                address: '1 Đại Cồ Việt',
                district: 'Hai Bà Trưng',
                lat: 21.006,
                lng: 105.8435,
                trustScore: 4.6,
                reviewCount: 3,
                mapVerified: true,
                businessLicenseCode: null,
                businessLicenseVerified: true,
                warningFlag: null,
              },
            ]);
          }
          return makeSelectChain([]);
        }),
      })),
    };

    const dir = await loadCompanyDirectory(fakeDb as never);
    expect(dir).toHaveLength(1);
    expect(dir[0]).toMatchObject({ id: COMPANY_1, name: 'Highlands Bách Khoa', trustScore: 4.6 });
    expect('photos' in dir[0]).toBe(false);
    expect(queriedTables).toEqual([companies]);
  });
});

describe('DAL applications & profile guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null from getExistingApplicationForJob without querying DB when jobId is malformed', async () => {
    await expect(getExistingApplicationForJob(USER_A, 'bad-job-id')).resolves.toBeNull();
    expect(mockGetDb).not.toHaveBeenCalled();
  });

  it('returns empty array from getAnchorZones when anchor_zones table is empty', async () => {
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn(() => makeSelectChain([])),
      })),
    });

    const zones = await getAnchorZones();
    expect(zones).toEqual([]);
  });

  it('converts student_busy_blocks into BusyScheduleMap and returns empty map for invalid UUID', async () => {
    const empty = await getBusyScheduleByUserId('not-a-uuid');
    expect(empty.mon).toEqual([]);
    expect(mockGetDb).not.toHaveBeenCalled();

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn(() =>
          makeSelectChain([
            {
              id: 'b1',
              profileId: USER_A,
              weekday: 'mon',
              startMinute: 480,
              endMinute: 483,
            },
          ])
        ),
      })),
    });

    const blocks = await getBusyBlocksByUserId(USER_A);
    expect(blocks).toEqual([{ weekday: 'mon', startMinute: 480, endMinute: 483 }]);

    const busy = await getBusyScheduleByUserId(USER_A);
    expect(busy.mon).toEqual([480, 481, 482]);
  });

  it('getSessionUser returns null when Supabase is not configured', async () => {
    mockIsSupabaseConfigured.mockReturnValue(false);
    await expect(getSessionUser()).resolves.toBeNull();
  });

  it('getThreadsForUser computes peerHasReviewed, unreadTotal, sorting, and contextJobIdByCompanyId', async () => {
    const t1 = new Date('2026-04-15T09:00:00Z');
    const t2 = new Date('2026-04-15T10:00:00Z');
    const t3 = new Date('2026-04-15T11:00:00Z');
    const future = new Date(Date.now() + 86_400_000);

    const tableRows = new Map<unknown, unknown[]>([
      [
        chatThreads,
        [
          {
            id: THREAD_1,
            participantAId: USER_A,
            participantBId: USER_B,
            contextPostId: POST_1,
            contextCompanyId: COMPANY_1,
            createdAt: t1,
            updatedAt: t2,
          },
        ],
      ],
      [
        profiles,
        [
          {
            id: USER_B,
            fullName: 'Trần Quốc Bảo',
            university: TEST_UNIVERSITY,
            major: 'Điện tử Viễn thông',
            yearLabel: 'Năm 4',
            phone: '0987654321',
            email: 'bao@hust.edu.vn',
            skills: [],
            bio: '',
            reputationPoints: 80,
            verifiedStudent: true,
            scheduleSetupCompleted: true,
            anchorLabel: 'KTX Bách Khoa',
            anchorLat: 21.0056,
            anchorLng: 105.8431,
            createdAt: t1,
            updatedAt: t1,
          },
        ],
      ],
      [communityPosts, [{ authorId: USER_B }]],
      [
        chatMessages,
        [
          {
            id: 'm1',
            threadId: THREAD_1,
            senderId: USER_B,
            body: 'Tin cũ đã đọc',
            profileCardSnapshot: null,
            sentAt: t1,
          },
          {
            id: 'm2',
            threadId: THREAD_1,
            senderId: USER_B,
            body: 'Tin mới chưa đọc',
            profileCardSnapshot: null,
            sentAt: t3,
          },
        ],
      ],
      [chatThreadReads, [{ threadId: THREAD_1, userId: USER_A, lastReadAt: t2 }]],
      [jobListings, [{ id: JOB_1, companyId: COMPANY_1, updatedAt: t2, expiresAt: future }]],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn((fields?: Record<string, unknown>) => ({
        from: vi.fn((table: unknown) => {
          if (table === chatMessages && fields && 'unread' in fields) {
            return makeSelectChain([{ threadId: THREAD_1, unread: 1 }]);
          }
          return makeSelectChain(tableRows.get(table) ?? []);
        }),
      })),
    });

    const result = await getThreadsForUser(USER_A);

    expect(result.unreadTotal).toBe(1);
    expect(result.threads).toHaveLength(1);
    expect(result.threads[0]).toMatchObject({
      id: THREAD_1,
      peerId: USER_B,
      peerName: 'Trần Quốc Bảo',
      peerHasReviewed: true,
      unreadCount: 1,
    });
    expect(result.contextJobIdByCompanyId[COMPANY_1]).toBe(JOB_1);
  });

  it('getThreadsForUser keeps quiet threads and counts >50 unread via SQL aggregate instead of a global LIMIT (Review Focus #3)', async () => {
    const THREAD_2 = '12121212-1212-4121-8121-121212121212';
    const base = Date.parse('2026-04-15T09:00:00Z');
    const mk = (id: string, threadId: string, minute: number) => ({
      id,
      threadId,
      senderId: USER_B,
      body: id,
      profileCardSnapshot: null,
      sentAt: new Date(base + minute * 60_000),
    });
    const busyThreadMessages = Array.from({ length: 50 }, (_, i) => mk(`a${i}`, THREAD_1, 100 + i));
    const quietThreadMessages = Array.from({ length: 5 }, (_, i) => mk(`b${i}`, THREAD_2, i));

    const messageChains: Array<Record<string, unknown>> = [];
    const threadRow = (id: string) => ({
      id,
      participantAId: USER_A,
      participantBId: USER_B,
      contextPostId: null,
      contextCompanyId: null,
      createdAt: new Date(base),
      updatedAt: new Date(base),
    });

    mockGetDb.mockReturnValue({
      select: vi.fn((fields?: Record<string, unknown>) => ({
        from: vi.fn((table: unknown) => {
          if (table === chatThreads) {
            return makeSelectChain([threadRow(THREAD_1), threadRow(THREAD_2)]);
          }
          if (table === chatMessages && fields && 'unread' in fields) {
            return makeSelectChain([
              { threadId: THREAD_1, unread: 65 },
              { threadId: THREAD_2, unread: 5 },
            ]);
          }
          if (table === chatMessages) {
            const chain = makeSelectChain([...busyThreadMessages, ...quietThreadMessages]);
            messageChains.push(chain);
            return chain;
          }
          if (table === profiles) {
            return makeSelectChain([
              {
                id: USER_B,
                fullName: 'Trần Quốc Bảo',
                yearLabel: 'Năm 4',
                major: 'CNTT',
                university: TEST_UNIVERSITY,
              },
            ]);
          }
          return makeSelectChain([]);
        }),
      })),
    });

    const result = await getThreadsForUser(USER_A);

    const quiet = result.threads.find((t) => t.id === THREAD_2);
    const busy = result.threads.find((t) => t.id === THREAD_1);
    expect(quiet?.messages).toHaveLength(5);
    expect(busy?.messages).toHaveLength(50);
    expect(busy?.unreadCount).toBe(65);
    expect(quiet?.unreadCount).toBe(5);
    expect(result.unreadTotal).toBe(70);
    // per-thread window via subquery join: no shared global LIMIT on the messages query
    expect(
      messageChains.every((chain) => !(chain.limit as ReturnType<typeof vi.fn>).mock.calls.length)
    ).toBe(true);
  });

  it('getJobDetailById canonicalizes siblings and hydrates company, shifts, scheduleMatch, and existingApplication', async () => {
    const now = new Date('2026-04-15T10:00:00Z');
    const future = new Date(Date.now() + 86_400_000);

    const listingA = {
      id: JOB_1,
      dedupeKey: 'highlands-barista',
      companyId: COMPANY_1,
      createdBy: null,
      title: 'Barista Part-time',
      hourlyWageVnd: 32000,
      payCycle: 'Theo tháng',
      description: 'Pha chế',
      hasWrittenContract: true,
      depositRequired: false,
      holdIdCard: false,
      probationNote: 'Không thử việc không lương',
      sourceName: 'StudentVerified',
      status: 'new' as const,
      postedAt: now,
      updatedAt: now,
      expiresAt: future,
    };
    const listingB = {
      ...listingA,
      id: JOB_2,
      sourceName: 'FacebookGroupHUST',
    };

    const selectJobCalls = [makeSelectChain([listingA]), makeSelectChain([listingA, listingB])];
    let jobQueryIdx = 0;

    const tableRows = new Map<unknown, unknown[]>([
      [
        jobShifts,
        [
          {
            id: 's1',
            jobId: JOB_1,
            label: 'Ca Tối T2',
            days: ['mon'],
            startHour: 18,
            endHour: 22,
            period: 'evening',
          },
        ],
      ],
      [jobEditHistory, []],
      [
        companies,
        [
          {
            id: COMPANY_1,
            name: 'Highlands Bách Khoa',
            category: 'F&B',
            address: '1 Đại Cồ Việt',
            district: 'Hai Bà Trưng',
            lat: 21.006,
            lng: 105.8435,
            trustScore: 4.8,
            reviewCount: 2,
            mapVerified: true,
            businessLicenseCode: '0101234567',
            businessLicenseVerified: true,
            warningFlag: null,
            videoPreview: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      ],
      [companyPhotos, []],
      [studentBusyBlocks, []],
      [communityPosts, []],
      [
        applications,
        [
          {
            application: {
              id: 'app-1',
              jobId: JOB_1,
              companyId: COMPANY_1,
              applicantId: USER_A,
              selectedShiftIds: ['s1'],
              selectedShiftLabels: ['Ca Tối T2'],
              applicantName: 'Minh Anh',
              university: TEST_UNIVERSITY,
              phone: '0912345678',
              email: 'minhanh@hust.edu.vn',
              introNote: 'Sẵn sàng làm tối',
              attachmentPath: null,
              attachmentName: null,
              confirmedTerms: true,
              status: 'submitted' as const,
              submittedAt: now,
            },
            jobTitle: 'Barista Part-time',
            companyName: 'Highlands Bách Khoa',
          },
        ],
      ],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          if (table === jobListings) {
            return selectJobCalls[jobQueryIdx++] ?? makeSelectChain([]);
          }
          return makeSelectChain(tableRows.get(table) ?? []);
        }),
      })),
    });

    const detail = await getJobDetailById(USER_A, JOB_1);

    expect(detail).not.toBeNull();
    expect(detail?.job.duplicateCount).toBe(2);
    expect(detail?.job.mergedSources).toEqual(['StudentVerified', 'FacebookGroupHUST']);
    expect(detail?.scheduleMatch.matchPercent).toBe(100);
    expect(detail?.existingApplication?.id).toBe('app-1');
    expect(detail?.allCompanies).toHaveLength(1);
    expect(detail?.anchorZones).toEqual([]);
  });

  it('getUserApplications and getUserActivityHistory return empty results safely for invalid UUIDs', async () => {
    await expect(getUserApplications('bad-uuid')).resolves.toEqual([]);
    await expect(getUserActivityHistory('bad-uuid')).resolves.toEqual({
      applications: [],
      myPosts: [],
    });
    expect(mockGetDb).not.toHaveBeenCalled();
  });

  it('requireOnboardedUser throws UnauthorizedError or redirects to /login when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    await expect(requireOnboardedUser({ mode: 'throw' })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(requireOnboardedUser({ mode: 'redirect' })).rejects.toThrow(
      'NEXT_REDIRECT:/login'
    );
    expect(mockGetDb).not.toHaveBeenCalled();
  });

  it('getUnreadMessagesCount skips DB on invalid UUID and executes a single aggregate query for valid UUIDs', async () => {
    await expect(getUnreadMessagesCount('not-a-uuid')).resolves.toBe(0);
    expect(mockGetDb).not.toHaveBeenCalled();

    const fromMock = vi.fn(() => makeSelectChain([{ count: 4 }]));
    const selectMock = vi.fn(() => ({ from: fromMock }));
    mockGetDb.mockReturnValue({ select: selectMock });

    const unread = await getUnreadMessagesCount(USER_A);

    expect(unread).toBe(4);
    expect(selectMock).toHaveBeenCalledTimes(1);
    expect(fromMock).toHaveBeenCalledWith(chatMessages);
  });

  it('getFilteredJobsForUser skips querying profiles and anchorZones when filter.anchorPointPromise is provided', async () => {
    const queriedTables: unknown[] = [];
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          return makeSelectChain([]);
        }),
      })),
    });

    const result = await getFilteredJobsForUser(USER_A, {
      radiusKm: 10,
      anchorPointPromise: Promise.resolve({
        label: 'Nhà riêng Cầu Giấy',
        lat: 21.0368,
        lng: 105.7825,
      }),
    });

    expect(result.anchorPoint).toEqual({
      label: 'Nhà riêng Cầu Giấy',
      lat: 21.0368,
      lng: 105.7825,
    });
    expect(queriedTables).not.toContain(profiles);
    expect(queriedTables).not.toContain(anchorZones);
  });

  it('getFilteredJobsForUser never queries companyPhotos or jobEditHistory and skips jobShifts when no listings match', async () => {
    const now = new Date('2026-04-15T10:00:00Z');
    const future = new Date(Date.now() + 86_400_000);
    const queriedTables: unknown[] = [];

    let resolveListings!: (rows: unknown[]) => void;
    const listingsPromise = new Promise<unknown[]>((resolve) => {
      resolveListings = resolve;
    });

    const deferredChain: Record<string, unknown> = {
      innerJoin: vi.fn(() => deferredChain),
      where: vi.fn(() => deferredChain),
      orderBy: vi.fn(() => deferredChain),
      limit: vi.fn(() => listingsPromise),
      then: (resolve: (value: unknown[]) => unknown, reject?: (err: unknown) => unknown) =>
        listingsPromise.then(resolve, reject),
    };

    const companyRow = {
      id: COMPANY_1,
      name: 'Highlands Bách Khoa',
      category: 'F&B',
      address: '1 Đại Cồ Việt',
      district: 'Hai Bà Trưng',
      lat: 21.0368,
      lng: 105.7825,
      trustScore: 4.8,
      reviewCount: 2,
      mapVerified: true,
      businessLicenseCode: '0101234567',
      businessLicenseVerified: true,
      warningFlag: null,
    };

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          if (table === jobListings) {
            return deferredChain;
          }
          if (table === jobShifts) {
            return makeSelectChain([
              {
                id: 's-valid',
                jobId: JOB_1,
                label: 'Ca Tối',
                days: ['mon'],
                startHour: 18,
                endHour: 22,
                period: 'evening',
              },
            ]);
          }
          return makeSelectChain([]);
        }),
      })),
    });

    const resultPromise = getFilteredJobsForUser(USER_A, {
      radiusKm: 10,
      anchorPointPromise: Promise.resolve({
        label: 'Xuân Thủy - Cầu Giấy',
        lat: 21.0368,
        lng: 105.7825,
      }),
    });

    await Promise.resolve();

    expect(queriedTables).toContain(jobListings);
    expect(queriedTables).not.toContain(companyPhotos);
    expect(queriedTables).not.toContain(jobEditHistory);
    expect(queriedTables).not.toContain(profiles);
    expect(queriedTables).not.toContain(anchorZones);

    resolveListings([
      {
        job: {
          id: JOB_1,
          dedupeKey: 'highlands-barista',
          companyId: COMPANY_1,
          title: 'Barista Part-time',
          hourlyWageVnd: 32000,
          payCycle: 'Theo tháng',
          sourceName: 'StudentVerified',
          status: 'new' as const,
          postedAt: now,
          updatedAt: now,
          expiresAt: future,
        },
        company: companyRow,
      },
    ]);

    const result = await resultPromise;
    expect(result.anchorPoint).toEqual({
      label: 'Xuân Thủy - Cầu Giấy',
      lat: 21.0368,
      lng: 105.7825,
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.job.shifts.map((s) => s.id)).toEqual(['s-valid']);
    expect(queriedTables).not.toContain(companyPhotos);
    expect(queriedTables).not.toContain(jobEditHistory);

    // When 0 listings match, jobShifts query is skipped altogether
    queriedTables.length = 0;
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          return makeSelectChain([]);
        }),
      })),
    });

    const emptyRes = await getFilteredJobsForUser(USER_A, {
      radiusKm: 2,
      anchorPointPromise: Promise.resolve({
        label: 'Xuân Thủy - Cầu Giấy',
        lat: 21.0368,
        lng: 105.7825,
      }),
    });
    expect(emptyRes.items).toEqual([]);
    expect(queriedTables).not.toContain(jobShifts);
  });

  it('getJobApplyDataById validates UUID before DB and skips community/anchorZones tables', async () => {
    await expect(getJobApplyDataById(USER_A, 'invalid-uuid')).resolves.toBeNull();
    expect(mockGetDb).not.toHaveBeenCalled();

    const now = new Date('2026-04-15T10:00:00Z');
    const future = new Date(Date.now() + 86_400_000);
    const queriedTables: unknown[] = [];

    const listingA = {
      id: JOB_1,
      dedupeKey: 'highlands-barista',
      companyId: COMPANY_1,
      createdBy: null,
      title: 'Barista Part-time',
      hourlyWageVnd: 32000,
      payCycle: 'Theo tháng',
      description: 'Pha chế',
      hasWrittenContract: true,
      depositRequired: false,
      holdIdCard: false,
      probationNote: '',
      sourceName: 'StudentVerified',
      status: 'new' as const,
      postedAt: now,
      updatedAt: now,
      expiresAt: future,
    };

    let listingCalls = 0;
    const tableRows = new Map<unknown, unknown[]>([
      [
        jobShifts,
        [
          {
            id: 's1',
            jobId: JOB_1,
            label: 'Ca Tối T2',
            days: ['mon'],
            startHour: 18,
            endHour: 22,
            period: 'evening',
          },
        ],
      ],
      [jobEditHistory, []],
      [
        companies,
        [
          {
            id: COMPANY_1,
            name: 'Highlands Bách Khoa',
            category: 'F&B',
            address: '1 Đại Cồ Việt',
            district: 'Hai Bà Trưng',
            lat: 21.006,
            lng: 105.8435,
            trustScore: 4.8,
            reviewCount: 2,
            mapVerified: true,
            businessLicenseCode: '0101234567',
            businessLicenseVerified: true,
            warningFlag: null,
            videoPreview: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      ],
      [companyPhotos, []],
      [studentBusyBlocks, []],
      [applications, []],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          if (table === jobListings) {
            listingCalls += 1;
            return makeSelectChain([listingA]);
          }
          return makeSelectChain(tableRows.get(table) ?? []);
        }),
      })),
    });

    const payload = await getJobApplyDataById(USER_A, JOB_1);

    expect(payload).not.toBeNull();
    expect(payload?.job.id).toBe(JOB_1);
    expect(payload?.company.id).toBe(COMPANY_1);
    expect(payload?.shifts).toHaveLength(1);
    expect(payload?.scheduleMatch.matchPercent).toBe(100);
    expect(payload?.existingApplication).toBeNull();
    expect(listingCalls).toBe(2);
    expect(queriedTables).not.toContain(communityPosts);
    expect(queriedTables).not.toContain(postComments);
    expect(queriedTables).not.toContain(postHelpfulVotes);
    expect(queriedTables).not.toContain(anchorZones);
  });

  it('getMessagesPageData returns empty payload without DB for malformed userId', async () => {
    await expect(getMessagesPageData('bad-user-id')).resolves.toEqual({
      threads: [],
      unreadTotal: 0,
      contextJobIdByCompanyId: {},
      companies: [],
      posts: [],
    });
    expect(mockGetDb).not.toHaveBeenCalled();
  });

  it('getMessagesPageData skips companies, companyPhotos, and anchorZones when threads have no context IDs', async () => {
    const t1 = new Date('2026-04-15T09:00:00Z');
    const queriedTables: unknown[] = [];

    const tableRows = new Map<unknown, unknown[]>([
      [
        chatThreads,
        [
          {
            id: THREAD_1,
            participantAId: USER_A,
            participantBId: USER_B,
            contextPostId: null,
            contextCompanyId: null,
            createdAt: t1,
            updatedAt: t1,
          },
        ],
      ],
      [
        profiles,
        [
          {
            id: USER_B,
            fullName: 'Trần Quốc Bảo',
            university: TEST_UNIVERSITY,
            major: 'CNTT',
            yearLabel: 'Năm 4',
            phone: '0987654321',
            email: 'bao@hust.edu.vn',
            skills: [],
            bio: '',
            reputationPoints: 50,
            verifiedStudent: true,
            scheduleSetupCompleted: true,
            anchorLabel: 'KTX Bách Khoa',
            anchorLat: 21.0056,
            anchorLng: 105.8431,
            createdAt: t1,
            updatedAt: t1,
          },
        ],
      ],
      [communityPosts, []],
      [chatMessages, []],
      [chatThreadReads, []],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          return makeSelectChain(tableRows.get(table) ?? []);
        }),
      })),
    });

    const data = await getMessagesPageData(USER_A);

    expect(data.threads).toHaveLength(1);
    expect(data.companies).toEqual([]);
    expect(data.posts).toEqual([]);
    expect(queriedTables).not.toContain(companies);
    expect(queriedTables).not.toContain(companyPhotos);
    expect(queriedTables).not.toContain(anchorZones);
  });

  it('getMessagesPageData fetches only thread-referenced companies and posts without querying anchorZones', async () => {
    const t1 = new Date('2026-04-15T09:00:00Z');
    const future = new Date(Date.now() + 86_400_000);
    const queriedTables: unknown[] = [];
    let communityPostQueries = 0;

    const companyRow = {
      id: COMPANY_1,
      name: 'Highlands Bách Khoa',
      category: 'F&B',
      address: '1 Đại Cồ Việt',
      district: 'Hai Bà Trưng',
      lat: 21.006,
      lng: 105.8435,
      trustScore: 4.8,
      reviewCount: 2,
      mapVerified: true,
      businessLicenseCode: '0101234567',
      businessLicenseVerified: true,
      warningFlag: null,
      videoPreview: null,
      createdAt: t1,
      updatedAt: t1,
    };

    const hydratedPostRow = {
      post: {
        id: POST_1,
        type: 'review' as const,
        companyId: COMPANY_1,
        authorId: USER_B,
        verifiedWorker: true,
        interviewedOnly: false,
        title: 'Review Highlands Bách Khoa',
        content: 'Môi trường tốt',
        ratingSalaryTransparency: 5,
        ratingEnvironment: 4,
        ratingScheduleFlexibility: 5,
        ratingBenefits: 4,
        ratingJobQuality: 5,
        evidenceImages: [],
        helpfulCount: 3,
        createdAt: t1,
      },
      authorName: 'Trần Quốc Bảo',
      authorUniversity: TEST_UNIVERSITY,
      authorReputationPoints: 80,
    };

    const tableRows = new Map<unknown, unknown[]>([
      [
        chatThreads,
        [
          {
            id: THREAD_1,
            participantAId: USER_A,
            participantBId: USER_B,
            contextPostId: POST_1,
            contextCompanyId: COMPANY_1,
            createdAt: t1,
            updatedAt: t1,
          },
        ],
      ],
      [
        profiles,
        [
          {
            id: USER_B,
            fullName: 'Trần Quốc Bảo',
            university: TEST_UNIVERSITY,
            major: 'CNTT',
            yearLabel: 'Năm 4',
            phone: '0987654321',
            email: 'bao@hust.edu.vn',
            skills: [],
            bio: '',
            reputationPoints: 80,
            verifiedStudent: true,
            scheduleSetupCompleted: true,
            anchorLabel: 'KTX Bách Khoa',
            anchorLat: 21.0056,
            anchorLng: 105.8431,
            createdAt: t1,
            updatedAt: t1,
          },
        ],
      ],
      [chatMessages, []],
      [chatThreadReads, []],
      [jobListings, [{ id: JOB_1, companyId: COMPANY_1, updatedAt: t1, expiresAt: future }]],
      [companies, [companyRow]],
      [companyPhotos, []],
      [postComments, []],
      [postHelpfulVotes, []],
    ]);

    mockGetDb.mockReturnValue({
      select: vi.fn((fields?: Record<string, unknown>) => ({
        from: vi.fn((table: unknown) => {
          queriedTables.push(table);
          if (table === communityPosts) {
            communityPostQueries += 1;
            if (fields && 'title' in fields) {
              return makeSelectChain([{ id: POST_1, title: hydratedPostRow.post.title }]);
            }
            return makeSelectChain([{ authorId: USER_B }]);
          }
          return makeSelectChain(tableRows.get(table) ?? []);
        }),
      })),
    });

    const data = await getMessagesPageData(USER_A);

    expect(data.threads).toHaveLength(1);
    expect(data.companies.map((c) => c.id)).toEqual([COMPANY_1]);
    expect(data.posts.map((p) => p.id)).toEqual([POST_1]);
    expect(data.contextJobIdByCompanyId[COMPANY_1]).toBe(JOB_1);
    expect(communityPostQueries).toBe(2);
    expect(queriedTables).not.toContain(anchorZones);
  });

  it('does not amplify retries beyond 2 attempts on transient 08006 and fails fast in 1 attempt on 57014 statement timeout', async () => {
    let listingAttempts = 0;
    const connErr = new Error('Failed query', { cause: { code: '08006' } });

    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          if (table === jobListings) {
            listingAttempts += 1;
            const failingChain: Record<string, unknown> = {
              innerJoin: vi.fn(() => failingChain),
              orderBy: vi.fn(() => Promise.reject(connErr)),
              where: vi.fn(() => failingChain),
              limit: vi.fn(() => Promise.reject(connErr)),
              then: (_resolve: unknown, reject?: (err: unknown) => unknown) =>
                Promise.reject(connErr).then(_resolve as never, reject),
            };
            return failingChain;
          }
          return makeSelectChain([]);
        }),
      })),
    });

    await expect(
      getFilteredJobsForUser(USER_A, { anchorPointPromise: Promise.resolve(null) })
    ).rejects.toBe(connErr);
    expect(listingAttempts).toBe(2);

    listingAttempts = 0;
    const timeoutErr = new Error('Failed query', { cause: { code: '57014' } });
    mockGetDb.mockReturnValue({
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          if (table === jobListings) {
            listingAttempts += 1;
            const failingChain: Record<string, unknown> = {
              innerJoin: vi.fn(() => failingChain),
              orderBy: vi.fn(() => Promise.reject(timeoutErr)),
              where: vi.fn(() => failingChain),
              limit: vi.fn(() => Promise.reject(timeoutErr)),
              then: (_resolve: unknown, reject?: (err: unknown) => unknown) =>
                Promise.reject(timeoutErr).then(_resolve as never, reject),
            };
            return failingChain;
          }
          return makeSelectChain([]);
        }),
      })),
    });

    await expect(
      getFilteredJobsForUser(USER_A, { anchorPointPromise: Promise.resolve(null) })
    ).rejects.toBe(timeoutErr);
    expect(listingAttempts).toBe(1);
  });
});
