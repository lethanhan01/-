import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudentProfile } from '@/domain/types';

const TEST_UNIVERSITY = 'Đại học Bách khoa Hà Nội';

vi.mock('server-only', () => ({}));

const {
  mockRevalidatePath,
  mockHeaders,
  mockSignInWithPassword,
  mockSignUp,
  mockSignOut,
  mockRequireAuth,
  mockRequireOnboardedUser,
  mockGetOrCreateProfile,
  mockRecomputeCompanyTrustScore,
  mockResolvePublicEvidenceUrl,
  mockGetDb,
} = vi.hoisted(() => ({
  mockRevalidatePath: vi.fn(),
  mockHeaders: vi.fn(
    async () => new Headers({ host: 'localhost:3000', 'x-forwarded-proto': 'http' })
  ),
  mockSignInWithPassword: vi.fn(),
  mockSignUp: vi.fn(),
  mockSignOut: vi.fn(),
  mockRequireAuth: vi.fn(),
  mockRequireOnboardedUser: vi.fn(),
  mockGetOrCreateProfile: vi.fn(),
  mockRecomputeCompanyTrustScore: vi.fn(),
  mockResolvePublicEvidenceUrl: vi.fn(
    (storagePath: string) =>
      `https://example.supabase.co/storage/v1/object/public/evidence-images/${storagePath}`
  ),
  mockGetDb: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock('next/headers', () => ({
  headers: mockHeaders,
}));

vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signUp: mockSignUp,
      signOut: mockSignOut,
    },
  })),
}));

vi.mock('@/server/dal/auth', () => ({
  requireAuth: mockRequireAuth,
  requireOnboardedUser: mockRequireOnboardedUser,
  getOrCreateProfile: mockGetOrCreateProfile,
}));

vi.mock('@/server/dal/community', () => ({
  recomputeCompanyTrustScore: mockRecomputeCompanyTrustScore,
}));

vi.mock('@/server/supabase/storage', async () => {
  const actual = await vi.importActual<typeof import('@/server/supabase/storage')>(
    '@/server/supabase/storage'
  );
  return {
    ...actual,
    resolvePublicEvidenceUrl: mockResolvePublicEvidenceUrl,
  };
});

vi.mock('@/server/db', () => ({
  getDb: mockGetDb,
}));

import { completeScheduleSetupAction, signInAction, signOutAction, signUpAction } from './auth';
import { addCommentAction, createPostAction, toggleHelpfulAction } from './community';
import { shareTrustedJobAction, submitApplicationAction, submitScamReportAction } from './jobs';
import { markThreadReadAction, openOrCreateThreadAction, sendMessageAction } from './messages';
import { saveBusyScheduleAction, updateProfileAction } from './profile';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const PEER_ID = '22222222-2222-4222-8222-222222222222';
const COMPANY_ID = '33333333-3333-4333-8333-333333333333';
const JOB_ID = '44444444-4444-4444-8444-444444444444';
const SHIFT_ID = '55555555-5555-4555-8555-555555555555';
const POST_ID = '66666666-6666-4666-8666-666666666666';
const THREAD_ID = '77777777-7777-4777-8777-777777777777';
const FILE_ID = '88888888-8888-4888-8888-888888888888';

const BASE_USER = {
  id: USER_ID,
  email: 'minhanh@sis.hust.edu.vn',
  emailConfirmedAt: '2026-01-01T00:00:00.000Z',
  userMetadata: {},
};

const BASE_PROFILE: StudentProfile = {
  id: USER_ID,
  fullName: 'Nguyễn Minh Anh',
  university: TEST_UNIVERSITY,
  major: 'Khoa học Máy tính',
  yearLabel: 'Năm 3',
  phone: '0912345678',
  email: 'minhanh@sis.hust.edu.vn',
  skills: ['Pha chế', 'Tiếng Anh'],
  bio: 'Sinh viên Bách khoa tìm việc part-time',
  reputationPoints: 45,
  verifiedStudent: true,
  anchorPoint: {
    label: 'Đại học Bách khoa Hà Nội',
    lat: 21.0056,
    lng: 105.8431,
  },
  scheduleSetupCompleted: true,
};

interface MockDbPlan {
  selectQueue?: unknown[][];
  insertQueue?: unknown[][];
  updateQueue?: unknown[][];
  deleteQueue?: unknown[][];
  insertErrors?: (Error | null)[];
}

function createMockDb(plan: MockDbPlan = {}) {
  const selectQueue = [...(plan.selectQueue ?? [])];
  const insertQueue = [...(plan.insertQueue ?? [])];
  const updateQueue = [...(plan.updateQueue ?? [])];
  const deleteQueue = [...(plan.deleteQueue ?? [])];
  const insertErrors = [...(plan.insertErrors ?? [])];

  const insertedRecords: { table: unknown; values: unknown }[] = [];
  const updatedRecords: { table: unknown; values: unknown }[] = [];
  const deletedTables: unknown[] = [];

  const nextFrom = (queue: unknown[][]) => (queue.length > 0 ? queue.shift()! : []);

  const makeSelectChain = () => {
    const resolve = () => Promise.resolve(nextFrom(selectQueue));
    const chain = {
      from: vi.fn(() => chain),
      where: vi.fn(() => chain),
      limit: vi.fn(() => resolve()),
      orderBy: vi.fn(() => chain),
      then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
        resolve().then(onFulfilled, onRejected),
    };
    return chain;
  };

  const makeInsertChain = (table: unknown) => {
    let errorToThrow: Error | null = null;
    const resolve = () => {
      if (errorToThrow) {
        return Promise.reject(errorToThrow);
      }
      return Promise.resolve(nextFrom(insertQueue));
    };
    const chain = {
      values: vi.fn((values: unknown) => {
        insertedRecords.push({ table, values });
        errorToThrow = insertErrors.length > 0 ? insertErrors.shift()! : null;
        return chain;
      }),
      onConflictDoNothing: vi.fn(() => chain),
      onConflictDoUpdate: vi.fn(() => chain),
      returning: vi.fn(() => resolve()),
      then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
        resolve().then(onFulfilled, onRejected),
    };
    return chain;
  };

  const makeUpdateChain = (table: unknown) => {
    const resolve = () => Promise.resolve(nextFrom(updateQueue));
    const chain = {
      set: vi.fn((values: unknown) => {
        updatedRecords.push({ table, values });
        return chain;
      }),
      where: vi.fn(() => chain),
      returning: vi.fn(() => resolve()),
      then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
        resolve().then(onFulfilled, onRejected),
    };
    return chain;
  };

  const makeDeleteChain = (table: unknown) => {
    deletedTables.push(table);
    const resolve = () => Promise.resolve(nextFrom(deleteQueue));
    const chain = {
      where: vi.fn(() => chain),
      returning: vi.fn(() => resolve()),
      then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
        resolve().then(onFulfilled, onRejected),
    };
    return chain;
  };

  const db = {
    select: vi.fn(() => makeSelectChain()),
    insert: vi.fn((table: unknown) => makeInsertChain(table)),
    update: vi.fn((table: unknown) => makeUpdateChain(table)),
    delete: vi.fn((table: unknown) => makeDeleteChain(table)),
    transaction: vi.fn(async <T>(cb: (tx: typeof db) => Promise<T>) => cb(db)),
  };

  return {
    db,
    insertedRecords,
    updatedRecords,
    deletedTables,
  };
}

describe('Server Actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue(BASE_USER);
    mockRequireOnboardedUser.mockResolvedValue({ user: BASE_USER, profile: BASE_PROFILE });
    mockGetOrCreateProfile.mockResolvedValue(BASE_PROFILE);
  });

  describe('auth actions', () => {
    it('signUpAction stores user-provided university and returns requiresEmailConfirmation=true when session is null', async () => {
      mockSignUp.mockResolvedValue({
        data: {
          user: {
            id: USER_ID,
            email: 'newstudent@neu.edu.vn',
            email_confirmed_at: null,
            user_metadata: {},
          },
          session: null,
        },
        error: null,
      });

      const result = await signUpAction({
        email: 'newstudent@neu.edu.vn',
        password: 'password123',
        fullName: 'Lê Hoàng Nam',
        university: 'Đại học Kinh tế Quốc dân',
        major: 'Kỹ thuật Máy tính',
        yearLabel: 'Năm 2',
        phone: '0988777666',
      });

      expect(mockSignUp).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'newstudent@neu.edu.vn',
          password: 'password123',
          options: expect.objectContaining({
            data: expect.objectContaining({
              fullName: 'Lê Hoàng Nam',
              university: 'Đại học Kinh tế Quốc dân',
              major: 'Kỹ thuật Máy tính',
              yearLabel: 'Năm 2',
              phone: '0988777666',
            }),
          }),
        })
      );
      expect(mockGetOrCreateProfile).not.toHaveBeenCalled();
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data).toEqual({ requiresEmailConfirmation: true });
        expect(result.message).toContain('email');
      }
    });

    it('signUpAction creates profile and returns redirectTo=/schedule/setup when session is immediately active', async () => {
      mockSignUp.mockResolvedValue({
        data: {
          user: {
            id: USER_ID,
            email: 'instant@sis.hust.edu.vn',
            email_confirmed_at: '2026-01-01T00:00:00.000Z',
            user_metadata: {},
          },
          session: { access_token: 'tok-123' },
        },
        error: null,
      });

      const result = await signUpAction({
        email: 'instant@sis.hust.edu.vn',
        password: 'password123',
        fullName: 'Phạm Thu Hà',
        university: TEST_UNIVERSITY,
        major: 'An toàn thông tin',
        yearLabel: 'Năm 3',
        phone: '0911222333',
      });

      expect(mockGetOrCreateProfile).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        ok: true,
        data: { requiresEmailConfirmation: false, redirectTo: '/schedule/setup' },
      });
    });

    it('signInAction maps invalid credentials to Vietnamese error message', async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials' },
      });

      const result = await signInAction({
        email: 'minhanh@sis.hust.edu.vn',
        password: 'wrongpassword',
      });

      expect(result).toEqual({
        ok: false,
        error: 'Email hoặc mật khẩu không chính xác.',
      });
    });

    it('signInAction routes to /schedule/setup when unonboarded and sanitizes returnTo when onboarded', async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: {
          user: {
            id: USER_ID,
            email: BASE_USER.email,
            email_confirmed_at: BASE_USER.emailConfirmedAt,
            user_metadata: {},
          },
          session: { access_token: 'tok' },
        },
        error: null,
      });

      mockGetOrCreateProfile.mockResolvedValueOnce({
        ...BASE_PROFILE,
        scheduleSetupCompleted: false,
      });
      const unonboarded = await signInAction({
        email: BASE_USER.email,
        password: 'password123',
        returnTo: '/community',
      });
      expect(unonboarded).toEqual({ ok: true, data: { redirectTo: '/schedule/setup' } });

      mockGetOrCreateProfile.mockResolvedValueOnce({
        ...BASE_PROFILE,
        scheduleSetupCompleted: true,
      });
      const safeRedirect = await signInAction({
        email: BASE_USER.email,
        password: 'password123',
        returnTo: '/community?tab=review',
      });
      expect(safeRedirect).toEqual({ ok: true, data: { redirectTo: '/community?tab=review' } });

      mockGetOrCreateProfile.mockResolvedValueOnce({
        ...BASE_PROFILE,
        scheduleSetupCompleted: true,
      });
      const blockedOpenRedirect = await signInAction({
        email: BASE_USER.email,
        password: 'password123',
        returnTo: '//evil.com/phish',
      });
      expect(blockedOpenRedirect).toEqual({ ok: true, data: { redirectTo: '/' } });
    });

    it('signOutAction signs out and revalidates root layout', async () => {
      mockSignOut.mockResolvedValue({ error: null });

      const result = await signOutAction();

      expect(result).toEqual({ ok: true, data: undefined });
      expect(mockRevalidatePath).toHaveBeenCalledWith('/', 'layout');
    });

    it('completeScheduleSetupAction replaces busy blocks and marks setup completed inside transaction', async () => {
      const { db, insertedRecords, updatedRecords } = createMockDb();
      mockGetDb.mockReturnValue(db);

      const result = await completeScheduleSetupAction([
        { weekday: 'mon', startMinute: 480, endMinute: 720 },
      ]);

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(mockGetOrCreateProfile).toHaveBeenCalledWith(BASE_USER);
      expect(mockGetOrCreateProfile.mock.invocationCallOrder[0]).toBeLessThan(
        db.transaction.mock.invocationCallOrder[0]
      );
      expect(insertedRecords).toHaveLength(1);
      expect(updatedRecords[0]?.values).toMatchObject({ scheduleSetupCompleted: true });
      expect(result).toEqual({ ok: true, data: { redirectTo: '/' } });
    });
  });

  describe('profile actions', () => {
    it('updateProfileAction strips immutable email field and updates allowed profile fields including university', async () => {
      const updatedRow = {
        id: BASE_PROFILE.id,
        fullName: 'Nguyễn Minh Anh Updated',
        university: 'Đại học Bách khoa Hà Nội (K68)',
        major: 'Trí tuệ nhân tạo',
        yearLabel: BASE_PROFILE.yearLabel,
        phone: BASE_PROFILE.phone,
        email: BASE_PROFILE.email,
        skills: BASE_PROFILE.skills,
        bio: BASE_PROFILE.bio,
        reputationPoints: BASE_PROFILE.reputationPoints,
        verifiedStudent: BASE_PROFILE.verifiedStudent,
        scheduleSetupCompleted: BASE_PROFILE.scheduleSetupCompleted,
        anchorLabel: 'Phòng trọ Ngõ Tự Do',
        anchorLat: 21.0021,
        anchorLng: 105.8452,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const { db, updatedRecords } = createMockDb({
        updateQueue: [[updatedRow]],
      });
      mockGetDb.mockReturnValue(db);

      const result = await updateProfileAction({
        fullName: 'Nguyễn Minh Anh Updated',
        university: 'Đại học Bách khoa Hà Nội (K68)',
        major: 'Trí tuệ nhân tạo',
        anchorPoint: {
          label: 'Phòng trọ Ngõ Tự Do',
          lat: 21.0021,
          lng: 105.8452,
        },
        email: 'attacker@evil.com',
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.anchorPoint).toEqual({
          label: 'Phòng trọ Ngõ Tự Do',
          lat: 21.0021,
          lng: 105.8452,
        });
      }
      expect(updatedRecords).toHaveLength(1);
      const setPayload = updatedRecords[0].values as Record<string, unknown>;
      expect(setPayload.fullName).toBe('Nguyễn Minh Anh Updated');
      expect(setPayload.university).toBe('Đại học Bách khoa Hà Nội (K68)');
      expect(setPayload.major).toBe('Trí tuệ nhân tạo');
      expect(setPayload.anchorLabel).toBe('Phòng trọ Ngõ Tự Do');
      expect(setPayload.anchorLat).toBe(21.0021);
      expect(setPayload.anchorLng).toBe(105.8452);
      expect('email' in setPayload).toBe(false);
      expect(mockRevalidatePath).toHaveBeenCalledWith('/profile');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/jobs');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    });

    it('updateProfileAction clears all 3 anchor columns when anchorPoint is null and rejects invalid coordinates', async () => {
      const clearedRow = {
        id: BASE_PROFILE.id,
        fullName: BASE_PROFILE.fullName,
        university: BASE_PROFILE.university,
        major: BASE_PROFILE.major,
        yearLabel: BASE_PROFILE.yearLabel,
        phone: BASE_PROFILE.phone,
        email: BASE_PROFILE.email,
        skills: BASE_PROFILE.skills,
        bio: BASE_PROFILE.bio,
        reputationPoints: BASE_PROFILE.reputationPoints,
        verifiedStudent: BASE_PROFILE.verifiedStudent,
        scheduleSetupCompleted: BASE_PROFILE.scheduleSetupCompleted,
        anchorLabel: null,
        anchorLat: null,
        anchorLng: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const { db, updatedRecords } = createMockDb({
        updateQueue: [[clearedRow]],
      });
      mockGetDb.mockReturnValue(db);

      const cleared = await updateProfileAction({ anchorPoint: null });
      expect(cleared.ok).toBe(true);
      if (cleared.ok) {
        expect(cleared.data.anchorPoint).toBeNull();
      }
      expect(updatedRecords).toHaveLength(1);
      const setPayload = updatedRecords[0].values as Record<string, unknown>;
      expect(setPayload.anchorLabel).toBeNull();
      expect(setPayload.anchorLat).toBeNull();
      expect(setPayload.anchorLng).toBeNull();

      const invalid = await updateProfileAction({
        anchorPoint: { label: '', lat: 95, lng: 105.84 },
      });
      expect(invalid.ok).toBe(false);
    });

    it('saveBusyScheduleAction replaces busy blocks in transaction and returns blockCount', async () => {
      const { db, insertedRecords } = createMockDb();
      mockGetDb.mockReturnValue(db);

      const result = await saveBusyScheduleAction([
        { weekday: 'mon', startMinute: 420, endMinute: 660 },
        { weekday: 'wed', startMinute: 780, endMinute: 1020 },
      ]);

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(insertedRecords).toHaveLength(1);
      expect(result).toEqual({ ok: true, data: { blockCount: 2 } });
    });
  });

  describe('community actions', () => {
    it('createPostAction rejects unowned or traversal evidenceImages paths before touching DB', async () => {
      const { db } = createMockDb();
      mockGetDb.mockReturnValue(db);

      const spoofingResult = await createPostAction({
        type: 'warning',
        title: 'Cảnh báo thu phí đồng phục',
        content: 'Cơ sở này yêu cầu đóng tiền đặt cọc trước khi nhận ca làm việc.',
        evidenceImages: [`${PEER_ID}/${FILE_ID}.png`],
      });

      expect(spoofingResult.ok).toBe(false);
      expect(db.transaction).not.toHaveBeenCalled();

      const traversalResult = await createPostAction({
        type: 'question',
        title: 'Hỏi về ca tối gần Bách Khoa',
        content: 'Có bạn nào đã làm ở quán này chưa cho mình xin ít kinh nghiệm.',
        evidenceImages: ['../other/secret.png'],
      });

      expect(traversalResult.ok).toBe(false);
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it('createPostAction handles review posts (+10 rep, public URL resolution, trustScore recompute)', async () => {
      const ownedPath = `${USER_ID}/${FILE_ID}.png`;
      const { db, insertedRecords, updatedRecords } = createMockDb({
        selectQueue: [[{ id: COMPANY_ID }]],
        insertQueue: [[{ id: POST_ID }]],
      });
      mockGetDb.mockReturnValue(db);

      const result = await createPostAction({
        type: 'review',
        companyId: COMPANY_ID,
        title: 'Review ca tối Highlands Tạ Quang Bửu',
        content: 'Lương trả đúng hạn mùng 5, quản lý hỗ trợ đổi ca linh hoạt mùa thi.',
        verifiedWorker: true,
        interviewedOnly: false,
        criteriaRatings: {
          salaryTransparency: 5,
          environment: 4,
          scheduleFlexibility: 5,
          benefits: 4,
          jobQuality: 5,
        },
        evidenceImages: [ownedPath],
      });

      expect(result).toEqual({ ok: true, data: { postId: POST_ID } });
      expect(mockResolvePublicEvidenceUrl).toHaveBeenCalledWith(ownedPath);
      expect(insertedRecords[0].values).toMatchObject({
        type: 'review',
        companyId: COMPANY_ID,
        authorId: USER_ID,
        evidenceImages: [
          `https://example.supabase.co/storage/v1/object/public/evidence-images/${ownedPath}`,
        ],
      });
      expect(updatedRecords).toHaveLength(1);
      expect(mockRecomputeCompanyTrustScore).toHaveBeenCalledWith(db, COMPANY_ID);
    });

    it('createPostAction handles question/warning posts (+5 rep, no trustScore recompute)', async () => {
      const { db, insertedRecords, updatedRecords } = createMockDb({
        insertQueue: [[{ id: POST_ID }]],
      });
      mockGetDb.mockReturnValue(db);

      const result = await createPostAction({
        type: 'question',
        title: 'Hỏi lịch làm cuối tuần gần cổng Parabol',
        content: 'Mình học thứ 2-6 muốn tìm việc làm thứ 7 chủ nhật quanh khu Bách Khoa.',
      });

      expect(result).toEqual({ ok: true, data: { postId: POST_ID } });
      expect(insertedRecords[0].values).toMatchObject({
        type: 'question',
        authorId: USER_ID,
      });
      expect(updatedRecords).toHaveLength(1);
      expect(mockRecomputeCompanyTrustScore).not.toHaveBeenCalled();
    });

    it('addCommentAction validates input, checks post exists, and inserts comment', async () => {
      const commentId = '99999999-9999-4999-8999-999999999999';
      const { db } = createMockDb({
        selectQueue: [[{ id: POST_ID }]],
        insertQueue: [[{ id: commentId }]],
      });
      mockGetDb.mockReturnValue(db);

      const result = await addCommentAction({
        postId: POST_ID,
        content: 'Cảm ơn review rất chi tiết của bạn!',
      });

      expect(result).toEqual({ ok: true, data: { commentId } });
      expect(mockRevalidatePath).toHaveBeenCalledWith('/community');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/jobs', 'layout');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/profile');
    });

    it('toggleHelpfulAction atomically inserts vote when absent and removes vote when present', async () => {
      // Case 1: Vote absent -> delete returns [], insert adds vote, count = 1
      const addMock = createMockDb({
        selectQueue: [[{ id: POST_ID }], [{ count: 1 }]],
        deleteQueue: [[]],
      });
      mockGetDb.mockReturnValue(addMock.db);

      const addResult = await toggleHelpfulAction(POST_ID);
      expect(addResult).toEqual({ ok: true, data: { helpfulByMe: true, helpfulCount: 1 } });
      expect(addMock.insertedRecords).toHaveLength(1);
      expect(addMock.updatedRecords[0]?.values).toEqual({ helpfulCount: 1 });

      // Case 2: Vote present -> delete returns [row], no insert, count = 0
      const removeMock = createMockDb({
        selectQueue: [[{ id: POST_ID }], [{ count: 0 }]],
        deleteQueue: [[{ postId: POST_ID }]],
      });
      mockGetDb.mockReturnValue(removeMock.db);

      const removeResult = await toggleHelpfulAction(POST_ID);
      expect(removeResult).toEqual({ ok: true, data: { helpfulByMe: false, helpfulCount: 0 } });
      expect(removeMock.insertedRecords).toHaveLength(0);
      expect(removeMock.updatedRecords[0]?.values).toEqual({ helpfulCount: 0 });
      expect(mockRevalidatePath).toHaveBeenCalledWith('/community');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/jobs', 'layout');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/profile');
    });
  });

  describe('jobs actions', () => {
    it('shareTrustedJobAction resolves zone from DB, creates unverified company with trustScore=0, and awards +15 rep', async () => {
      const { db, insertedRecords, updatedRecords } = createMockDb({
        selectQueue: [
          [
            {
              id: 'zone-bach-khoa-hn',
              label: 'Đại học Bách khoa Hà Nội',
              lat: 21.0056,
              lng: 105.8431,
            },
          ],
        ],
        insertQueue: [[{ id: COMPANY_ID }], [{ id: JOB_ID }], [], []],
      });
      mockGetDb.mockReturnValue(db);

      const result = await shareTrustedJobAction({
        newCompanyName: 'Quán Cà Phê Bách Khoa',
        newCompanyCategory: 'F&B / Cà phê',
        address: '15 Tạ Quang Bửu, Hai Bà Trưng, Hà Nội',
        zoneId: 'zone-bach-khoa-hn',
        title: 'Nhân viên pha chế ca tối',
        hourlyWageVnd: 28000,
        payCycle: 'Trả theo tháng',
        shiftPeriods: ['evening', 'weekend'],
        sourceName: 'Sinh viên chia sẻ',
        description: 'Hỗ trợ pha chế và phục vụ khách tại quán, lịch linh hoạt theo tuần.',
      });

      expect(result).toEqual({ ok: true, data: { jobId: JOB_ID, companyId: COMPANY_ID } });
      expect(db.transaction).toHaveBeenCalledTimes(1);
      // 4 inserts: company, job_listings, job_shifts, job_edit_history
      expect(insertedRecords).toHaveLength(4);
      expect(insertedRecords[0].values).toMatchObject({
        name: 'Quán Cà Phê Bách Khoa',
        district: 'Đại học Bách khoa Hà Nội',
        lat: 21.0056,
        lng: 105.8431,
        trustScore: 0,
        reviewCount: 0,
        mapVerified: false,
      });
      expect(insertedRecords[1].values).toMatchObject({
        companyId: COMPANY_ID,
        createdBy: USER_ID,
        status: 'new',
      });
      expect(Array.isArray(insertedRecords[2].values)).toBe(true);
      expect((insertedRecords[2].values as unknown[]).length).toBe(2);
      expect(updatedRecords).toHaveLength(1);

      const missingZoneDb = createMockDb({ selectQueue: [[]] });
      mockGetDb.mockReturnValue(missingZoneDb.db);
      const missingZoneResult = await shareTrustedJobAction({
        newCompanyName: 'Quán Mới',
        address: '15 Tạ Quang Bửu',
        zoneId: 'zone-khong-ton-tai',
        title: 'Nhân viên phục vụ',
        hourlyWageVnd: 28000,
        shiftPeriods: ['evening'],
        description: 'Mô tả công việc đầy đủ tối thiểu mười ký tự.',
      });
      expect(missingZoneResult.ok).toBe(false);
    });

    it('submitApplicationAction rejects unowned attachmentPath and accepts owned valid application', async () => {
      const badDb = createMockDb();
      mockGetDb.mockReturnValue(badDb.db);

      const rejected = await submitApplicationAction({
        jobId: JOB_ID,
        selectedShiftIds: [SHIFT_ID],
        applicantName: 'Nguyễn Minh Anh',
        university: 'Đại học Kinh tế Quốc dân',
        phone: '0912345678',
        email: 'minhanh@sis.hust.edu.vn',
        introNote: 'Em có thể làm ca tối.',
        attachmentPath: `${PEER_ID}/${FILE_ID}.pdf`,
        attachmentName: 'stolen-cv.pdf',
        confirmedTerms: true,
      });

      expect(rejected.ok).toBe(false);
      expect(badDb.db.transaction).not.toHaveBeenCalled();

      const appId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      const goodDb = createMockDb({
        selectQueue: [
          [{ id: JOB_ID, companyId: COMPANY_ID }],
          [{ id: SHIFT_ID, label: 'Ca Tối T2-T4-T6 (18:00 - 22:00)' }],
          [],
        ],
        insertQueue: [[{ id: appId }]],
      });
      mockGetDb.mockReturnValue(goodDb.db);

      const accepted = await submitApplicationAction({
        jobId: JOB_ID,
        selectedShiftIds: [SHIFT_ID],
        applicantName: 'Nguyễn Minh Anh',
        university: 'Đại học Kinh tế Quốc dân',
        phone: '0912345678',
        email: 'minhanh@sis.hust.edu.vn',
        introNote: 'Em có thể làm ca tối.',
        attachmentPath: `${USER_ID}/${FILE_ID}.pdf`,
        attachmentName: 'MinhAnh_CV.pdf',
        confirmedTerms: true,
      });

      expect(accepted).toEqual({ ok: true, data: { applicationId: appId } });
      expect(goodDb.insertedRecords[0].values).toMatchObject({
        jobId: JOB_ID,
        companyId: COMPANY_ID,
        applicantId: USER_ID,
        university: 'Đại học Kinh tế Quốc dân',
        status: 'submitted',
        attachmentPath: `${USER_ID}/${FILE_ID}.pdf`,
      });

      const duplicateDb = createMockDb({
        selectQueue: [
          [{ id: JOB_ID, companyId: COMPANY_ID }],
          [{ id: SHIFT_ID, label: 'Ca Tối T2-T4-T6 (18:00 - 22:00)' }],
          [{ id: appId }],
        ],
      });
      mockGetDb.mockReturnValue(duplicateDb.db);

      const duplicateResult = await submitApplicationAction({
        jobId: JOB_ID,
        selectedShiftIds: [SHIFT_ID],
        applicantName: 'Nguyễn Minh Anh',
        university: TEST_UNIVERSITY,
        phone: '0912345678',
        email: 'minhanh@sis.hust.edu.vn',
        confirmedTerms: true,
      });

      expect(duplicateResult.ok).toBe(false);
      expect(duplicateDb.insertedRecords).toHaveLength(0);
    });

    it('submitApplicationAction maps concurrent Postgres 23505 unique violation (direct and cause-wrapped) to duplicate error', async () => {
      const payload = {
        jobId: JOB_ID,
        selectedShiftIds: [SHIFT_ID],
        applicantName: 'Nguyễn Minh Anh',
        university: TEST_UNIVERSITY,
        phone: '0912345678',
        email: 'minhanh@sis.hust.edu.vn',
        confirmedTerms: true as const,
      };

      const directUniqueError = Object.assign(
        new Error('duplicate key value violates unique constraint'),
        {
          code: '23505',
        }
      );
      const directDb = createMockDb({
        selectQueue: [
          [{ id: JOB_ID, companyId: COMPANY_ID }],
          [{ id: SHIFT_ID, label: 'Ca Tối T2-T4-T6 (18:00 - 22:00)' }],
          [],
        ],
        insertErrors: [directUniqueError],
      });
      mockGetDb.mockReturnValue(directDb.db);

      const directResult = await submitApplicationAction(payload);
      expect(directResult).toEqual({
        ok: false,
        error: 'Bạn đã nộp hồ sơ cho công việc này trước đó.',
      });

      const wrappedUniqueError = new Error('Failed query: insert into "applications"', {
        cause: { code: '23505' },
      });
      const wrappedDb = createMockDb({
        selectQueue: [
          [{ id: JOB_ID, companyId: COMPANY_ID }],
          [{ id: SHIFT_ID, label: 'Ca Tối T2-T4-T6 (18:00 - 22:00)' }],
          [],
        ],
        insertErrors: [wrappedUniqueError],
      });
      mockGetDb.mockReturnValue(wrappedDb.db);

      const wrappedResult = await submitApplicationAction(payload);
      expect(wrappedResult).toEqual({
        ok: false,
        error: 'Bạn đã nộp hồ sơ cho công việc này trước đó.',
      });
    });

    it('submitScamReportAction inserts report, flags unflagged company, and awards +5 rep', async () => {
      const reportId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const { db, insertedRecords, updatedRecords } = createMockDb({
        selectQueue: [
          [{ id: JOB_ID, companyId: COMPANY_ID }],
          [{ id: COMPANY_ID, warningFlag: null }],
        ],
        insertQueue: [[{ id: reportId }]],
      });
      mockGetDb.mockReturnValue(db);

      const result = await submitScamReportAction({
        companyId: COMPANY_ID,
        jobId: JOB_ID,
        reasons: ['Thu phí đặt cọc'],
        details: 'Nhà tuyển dụng yêu cầu đóng 500k phí đồng phục trước khi thử việc.',
      });

      expect(result).toEqual({ ok: true, data: { reportId } });
      expect(insertedRecords).toHaveLength(1);
      // 2 updates: companies.warningFlag + profiles.reputationPoints
      expect(updatedRecords).toHaveLength(2);
    });

    it('submitScamReportAction rejects mismatched jobId and companyId without mutating DB', async () => {
      const otherCompanyId = '99999999-9999-4999-8999-999999999999';
      const { db, insertedRecords, updatedRecords } = createMockDb({
        selectQueue: [[{ id: JOB_ID, companyId: otherCompanyId }]],
      });
      mockGetDb.mockReturnValue(db);

      const result = await submitScamReportAction({
        companyId: COMPANY_ID,
        jobId: JOB_ID,
        reasons: ['Thu phí đặt cọc'],
        details: 'Nhà tuyển dụng yêu cầu đóng 500k phí đồng phục trước khi thử việc.',
      });

      expect(result).toEqual({
        ok: false,
        error: 'Tin tuyển dụng không thuộc doanh nghiệp được báo cáo.',
      });
      expect(insertedRecords).toHaveLength(0);
      expect(updatedRecords).toHaveLength(0);
    });
  });

  describe('messages actions', () => {
    it('openOrCreateThreadAction canonicalizes participant pair and handles 23505 race', async () => {
      const uniqueError = Object.assign(new Error('duplicate key'), { code: '23505' });
      const { db } = createMockDb({
        selectQueue: [[{ id: PEER_ID }], [], [{ id: THREAD_ID }]],
        insertErrors: [uniqueError, null],
      });
      mockGetDb.mockReturnValue(db);

      const result = await openOrCreateThreadAction({ peerId: PEER_ID });
      expect(result).toEqual({ ok: true, data: { threadId: THREAD_ID } });
    });

    it('sendMessageAction rejects non-participants', async () => {
      const otherA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      const otherB = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
      const { db, insertedRecords } = createMockDb({
        selectQueue: [[{ id: THREAD_ID, participantAId: otherA, participantBId: otherB }]],
      });
      mockGetDb.mockReturnValue(db);

      const result = await sendMessageAction({
        threadId: THREAD_ID,
        text: 'Xin chào!',
        includeProfileCard: false,
      });

      expect(result.ok).toBe(false);
      expect(insertedRecords).toHaveLength(0);
    });

    it('sendMessageAction freezes DB profile snapshot when includeProfileCard is true', async () => {
      const sentAt = new Date('2026-03-01T10:00:00.000Z');
      const msgId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
      const expectedSnapshot = {
        fullName: BASE_PROFILE.fullName,
        university: BASE_PROFILE.university,
        major: BASE_PROFILE.major,
        yearLabel: BASE_PROFILE.yearLabel,
        skills: BASE_PROFILE.skills,
        reputationPoints: BASE_PROFILE.reputationPoints,
      };
      const { db, insertedRecords } = createMockDb({
        selectQueue: [[{ id: THREAD_ID, participantAId: USER_ID, participantBId: PEER_ID }]],
        insertQueue: [
          [
            {
              id: msgId,
              threadId: THREAD_ID,
              senderId: USER_ID,
              body: 'Mình gửi thẻ hồ sơ nhé',
              profileCardSnapshot: expectedSnapshot,
              sentAt,
            },
          ],
          [],
        ],
      });
      mockGetDb.mockReturnValue(db);

      const result = await sendMessageAction({
        threadId: THREAD_ID,
        text: 'Mình gửi thẻ hồ sơ nhé',
        includeProfileCard: true,
        profileCard: { fullName: 'SPOOFED NAME', reputationPoints: 999999 },
      });

      expect(result.ok).toBe(true);
      expect(insertedRecords[0].values).toMatchObject({
        threadId: THREAD_ID,
        senderId: USER_ID,
        body: 'Mình gửi thẻ hồ sơ nhé',
        profileCardSnapshot: expectedSnapshot,
      });
      if (result.ok) {
        expect(result.data).toEqual({
          id: msgId,
          sender: 'me',
          senderId: USER_ID,
          text: 'Mình gửi thẻ hồ sơ nhé',
          sentAt: sentAt.toISOString(),
          profileCard: expectedSnapshot,
        });
      }
    });

    it('markThreadReadAction verifies participant and upserts read timestamp', async () => {
      const { db, insertedRecords } = createMockDb({
        selectQueue: [[{ id: THREAD_ID, participantAId: USER_ID, participantBId: PEER_ID }]],
      });
      mockGetDb.mockReturnValue(db);

      const result = await markThreadReadAction(THREAD_ID);

      expect(result).toEqual({ ok: true, data: undefined });
      expect(insertedRecords).toHaveLength(1);
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });
  });
});
