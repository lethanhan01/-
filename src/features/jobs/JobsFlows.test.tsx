import { StrictMode } from 'react';
import { render, screen, userEvent, waitFor, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Box, Button } from '@mantine/core';
import { Notifications, notifications } from '@mantine/notifications';
import type { JobScheduleMatch } from '@/domain/jobLogic';
import type {
  CanonicalJob,
  CommunityPost,
  Company,
  DedupeStats,
  MapJobItem,
  StudentAnchorPoint,
  StudentAnchorZone,
  StudentProfile,
} from '@/domain/types';

const TEST_UNIVERSITY = 'Đại học Bách khoa Hà Nội';

vi.mock('server-only', () => ({}));

const mockRouter = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
}));

const mockNotFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  })
);

const mockRequireOnboardedUser = vi.hoisted(() => vi.fn());
const mockGetJobDetailById = vi.hoisted(() => vi.fn());
const mockSubmitApplicationAction = vi.hoisted(() => vi.fn());
const mockSubmitScamReportAction = vi.hoisted(() => vi.fn());
const mockShareTrustedJobAction = vi.hoisted(() => vi.fn());
const mockCreatePostAction = vi.hoisted(() => vi.fn());
const mockUpdateProfileAction = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  notFound: mockNotFound,
}));

vi.mock('@/server/dal/auth', () => ({
  requireOnboardedUser: mockRequireOnboardedUser,
}));

vi.mock('@/server/dal/jobs', () => ({
  getJobDetailById: mockGetJobDetailById,
}));

vi.mock('@/server/actions/jobs', () => ({
  submitApplicationAction: mockSubmitApplicationAction,
  submitScamReportAction: mockSubmitScamReportAction,
  shareTrustedJobAction: mockShareTrustedJobAction,
}));

vi.mock('@/server/actions/community', () => ({
  createPostAction: mockCreatePostAction,
}));

vi.mock('@/server/actions/profile', () => ({
  updateProfileAction: mockUpdateProfileAction,
}));

vi.mock('@/components/Map/AnchorPointModal', () => ({
  AnchorPointModal: ({
    opened,
    initialValue,
    onSave,
    onClear,
    onClose,
  }: {
    opened: boolean;
    initialValue: StudentAnchorPoint | null;
    onSave: (next: StudentAnchorPoint) => Promise<boolean> | boolean;
    onClear?: () => Promise<boolean> | boolean;
    onClose: () => void;
  }) =>
    opened ? (
      <Box data-testid="mock-anchor-modal">
        <Button
          type="button"
          onClick={() => {
            void onSave({
              label: 'Phòng trọ Cầu Giấy',
              lat: 21.0368,
              lng: 105.7825,
            });
          }}
        >
          Lưu neo thử nghiệm
        </Button>
        {initialValue && onClear ? (
          <Button
            type="button"
            onClick={() => {
              void onClear();
            }}
          >
            Xóa neo thử nghiệm
          </Button>
        ) : null}
        <Button type="button" onClick={onClose}>
          Đóng neo thử nghiệm
        </Button>
      </Box>
    ) : null,
}));

vi.mock('@/components/Map/JobOpenMapDynamic', () => ({
  JobOpenMapDynamic: ({
    center,
    items,
    selectedJobId,
    locationSource,
    onLocateClick,
    onSwitchToAnchor,
    onEditAnchor,
  }: {
    center: StudentAnchorPoint | null;
    items: MapJobItem[];
    selectedJobId: string | null;
    locationSource?: 'anchor' | 'gps';
    onLocateClick?: () => void;
    onSwitchToAnchor?: () => void;
    onEditAnchor?: () => void;
  }) => (
    <Box
      data-testid="job-open-map-mock"
      data-count={String(items.length)}
      data-selected-job-id={selectedJobId ?? ''}
      data-location-source={locationSource ?? 'anchor'}
      data-anchor-label={center?.label ?? ''}
    >
      {onLocateClick ? (
        <Button type="button" onClick={onLocateClick}>
          Định vị thử nghiệm
        </Button>
      ) : null}
      {onSwitchToAnchor ? (
        <Button type="button" onClick={onSwitchToAnchor}>
          Chuyển neo thử nghiệm
        </Button>
      ) : null}
      {onEditAnchor ? (
        <Button type="button" onClick={onEditAnchor}>
          Mở chọn neo thử nghiệm
        </Button>
      ) : null}
    </Box>
  ),
}));

import JobApplyPage from '@/app/(app)/jobs/[jobId]/apply/page';
import JobDetailPage from '@/app/(app)/jobs/[jobId]/page';
import { JobApplyView } from './JobApplyView';
import { JobDetailView } from './JobDetailView';
import { JobsMapView } from './JobsMapView';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_ID = '22222222-2222-4222-8222-222222222222';
const COMPANY_2_ID = '22222222-2222-4222-8222-222222222223';
const JOB_ID = '33333333-3333-4333-8333-333333333333';
const JOB_2_ID = '33333333-3333-4333-8333-333333333334';
const SHIFT_1_ID = '44444444-4444-4444-8444-444444444444';
const SHIFT_2_ID = '44444444-4444-4444-8444-444444444445';
const POST_1_ID = '55555555-5555-4555-8555-555555555555';
const POST_2_ID = '55555555-5555-4555-8555-555555555556';
const AUTHOR_1_ID = '66666666-6666-4666-8666-666666666666';
const AUTHOR_2_ID = '66666666-6666-4666-8666-666666666667';

const SAMPLE_ANCHOR_ZONE: StudentAnchorZone = {
  id: 'zone-bach-khoa-hn',
  label: TEST_UNIVERSITY,
  lat: 21.0056,
  lng: 105.8431,
};

const SAMPLE_ANCHOR_POINT: StudentAnchorPoint = {
  label: TEST_UNIVERSITY,
  lat: 21.0056,
  lng: 105.8431,
};

const SAMPLE_DEDUPE_STATS: DedupeStats = {
  expiredHiddenCount: 1,
  mergedDuplicatesCount: 2,
};

const SAMPLE_PROFILE: StudentProfile = {
  id: USER_ID,
  fullName: 'Nguyễn Minh Anh',
  university: TEST_UNIVERSITY,
  major: 'Khoa học Máy tính',
  yearLabel: 'Năm 3',
  phone: '0912345678',
  email: 'minhanh@sis.hust.edu.vn',
  skills: ['Giao tiếp tốt', 'Tiếng Anh cơ bản'],
  bio: 'Sinh viên năm 3 rảnh các buổi tối T2-T4-T6 và cuối tuần.',
  reputationPoints: 45,
  verifiedStudent: true,
  anchorPoint: SAMPLE_ANCHOR_POINT,
  scheduleSetupCompleted: true,
};

const SAMPLE_COMPANY: Company = {
  id: COMPANY_ID,
  name: 'Highlands Coffee Tạ Quang Bửu',
  category: 'F&B - Cà phê',
  address: '15 Tạ Quang Bửu, Hai Bà Trưng, Hà Nội',
  district: 'Hai Bà Trưng',
  lat: 21.0049,
  lng: 105.8467,
  trustScore: 4.5,
  reviewCount: 2,
  mapVerified: true,
  businessLicenseCode: '0101234567',
  businessLicenseVerified: true,
  warningFlag: null,
  photos: [
    {
      id: 'photo-1',
      url: 'https://example.com/shop-1.jpg',
      caption: 'Quầy pha chế sạch sẽ',
    },
  ],
};

const SAMPLE_COMPANY_2: Company = {
  id: COMPANY_2_ID,
  name: 'Circle K Giải Phóng',
  category: 'Cửa hàng tiện lợi',
  address: '89 Giải Phóng, Hai Bà Trưng, Hà Nội',
  district: 'Hai Bà Trưng',
  lat: 21.0021,
  lng: 105.8412,
  trustScore: 4.2,
  reviewCount: 5,
  mapVerified: true,
  businessLicenseCode: '0109876543',
  businessLicenseVerified: true,
  warningFlag: null,
  photos: [],
};

const SAMPLE_JOB: CanonicalJob = {
  id: JOB_ID,
  dedupeKey: `${COMPANY_ID}:barista-part-time`,
  companyId: COMPANY_ID,
  title: 'Barista & Phục vụ Part-time',
  hourlyWageVnd: 32000,
  payCycle: 'Chuyển khoản hàng tháng',
  shifts: [
    {
      id: SHIFT_1_ID,
      label: 'Ca Tối T2-T4-T6 (18:00 - 22:00)',
      days: ['mon', 'wed', 'fri'],
      startHour: 18,
      endHour: 22,
      period: 'evening',
    },
    {
      id: SHIFT_2_ID,
      label: 'Ca Sáng T3-T5 (08:00 - 12:00)',
      days: ['tue', 'thu'],
      startHour: 8,
      endHour: 12,
      period: 'morning',
    },
  ],
  description: 'Pha chế đồ uống và hỗ trợ khách hàng theo ca linh hoạt gần Bách Khoa.',
  contractTerms: {
    hasWrittenContract: true,
    depositRequired: false,
    holdIdCard: false,
    probationNote: 'Thử việc 3 buổi hưởng 100% lương cơ bản.',
  },
  sourceName: 'Sinh viên Bách Khoa chia sẻ',
  status: 'new',
  postedAt: '2026-04-01T08:00:00.000Z',
  updatedAt: '2026-04-02T08:00:00.000Z',
  expiresAt: '2026-05-01T08:00:00.000Z',
  editHistory: [
    {
      at: '2026-04-02T03:30:00.000Z',
      note: 'Cập nhật phụ cấp gửi xe 100.000đ/tháng.',
    },
  ],
  mergedSources: ['Sinh viên Bách Khoa chia sẻ', 'Fanpage Tuyển dụng SV'],
  duplicateCount: 2,
};

const SAMPLE_JOB_2: CanonicalJob = {
  ...SAMPLE_JOB,
  id: JOB_2_ID,
  dedupeKey: `${COMPANY_2_ID}:cashier-part-time`,
  companyId: COMPANY_2_ID,
  title: 'Thu ngân ca đêm',
  hourlyWageVnd: 36000,
  status: 'urgent',
  mergedSources: ['Tuyển dụng trực tiếp'],
  duplicateCount: 1,
};

const SAMPLE_MAP_ITEMS: MapJobItem[] = [
  {
    job: SAMPLE_JOB,
    company: SAMPLE_COMPANY,
    distanceKm: 0.4,
    matchPercent: 50,
  },
  {
    job: SAMPLE_JOB_2,
    company: SAMPLE_COMPANY_2,
    distanceKm: 0.9,
    matchPercent: 0,
  },
];

const SAMPLE_SCHEDULE_MATCH: JobScheduleMatch = {
  shiftDetails: [
    {
      shift: SAMPLE_JOB.shifts[0],
      fitsSchedule: true,
      conflicts: [],
    },
    {
      shift: SAMPLE_JOB.shifts[1],
      fitsSchedule: false,
      conflicts: ['T3 08:00'],
    },
  ],
  matchingCount: 1,
  totalCount: 2,
  matchPercent: 50,
  isMatch: true,
};

const SAMPLE_POSTS: CommunityPost[] = [
  {
    id: POST_1_ID,
    type: 'review',
    companyId: COMPANY_ID,
    authorId: AUTHOR_1_ID,
    authorName: 'Trần Gia Bảo',
    authorUniversity: TEST_UNIVERSITY,
    verifiedWorker: true,
    interviewedOnly: false,
    title: 'Môi trường thân thiện, trả lương đúng hẹn',
    content: 'Quản lý linh hoạt hỗ trợ sinh viên đổi ca vào tuần thi cuối kỳ.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 5,
      benefits: 5,
      jobQuality: 5,
    },
    evidenceImages: ['https://example.com/ev-1.jpg'],
    helpfulCount: 10,
    createdAt: '2026-04-05T08:00:00.000Z',
    comments: [],
  },
  {
    id: POST_2_ID,
    type: 'review',
    companyId: COMPANY_ID,
    authorId: AUTHOR_2_ID,
    authorName: 'Lê Thu Hà',
    authorUniversity: TEST_UNIVERSITY,
    verifiedWorker: true,
    interviewedOnly: false,
    title: 'Lương 32k/h ổn định, cuối tuần khá đông khách',
    content: 'Quán đông vào tối thứ 7 nhưng đồng nghiệp hỗ trợ nhiệt tình.',
    criteriaRatings: {
      salaryTransparency: 4,
      environment: 4,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 4,
    },
    evidenceImages: [],
    helpfulCount: 4,
    createdAt: '2026-04-06T08:00:00.000Z',
    comments: [],
  },
];

describe('Task 9: Core Jobs Flows (MH-01, MH-03, MH-06)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifications.clean();
    window.sessionStorage.clear();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: undefined,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('MH-01: opens filter popover, fetches /api/jobs with onlyMatch=true, and refreshes data manually', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('onlyMatch=true')) {
        return new Response(
          JSON.stringify({
            items: [SAMPLE_MAP_ITEMS[0]],
            anchorPoint: SAMPLE_ANCHOR_POINT,
            dedupeStats: SAMPLE_DEDUPE_STATS,
            syncedAt: '2026-04-10T09:15:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          items: SAMPLE_MAP_ITEMS,
          anchorPoint: SAMPLE_ANCHOR_POINT,
          dedupeStats: SAMPLE_DEDUPE_STATS,
          syncedAt: '2026-04-10T09:20:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <>
        <Notifications />
        <JobsMapView
          initialItems={SAMPLE_MAP_ITEMS}
          anchorPoint={SAMPLE_ANCHOR_POINT}
          dedupeStats={SAMPLE_DEDUPE_STATS}
          initialSyncedAt="2026-04-10T09:00:00.000Z"
        />
      </>
    );

    expect(screen.getByText('Danh sách việc làm (2)')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Mở bộ lọc/i }));
    await user.click(screen.getByLabelText(/Chỉ hiện việc khớp lịch rảnh/i));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/^\/api\/jobs\?.*onlyMatch=true/),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    expect(await screen.findByText('Danh sách việc làm (1)')).toBeInTheDocument();

    // Manual refresh triggers live fetch and updates state + notification
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [SAMPLE_MAP_ITEMS[0]],
          anchorPoint: SAMPLE_ANCHOR_POINT,
          dedupeStats: SAMPLE_DEDUPE_STATS,
          syncedAt: '2026-04-10T09:30:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await user.click(screen.getByRole('button', { name: /Đồng bộ dữ liệu mới/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText(/Đã đồng bộ dữ liệu việc làm/i)).toBeInTheDocument();
  });

  it('MH-01 GPS: fetches /api/jobs with lat/lng on locate, shows error toast on permission denial, and handles out-of-Hanoi alert actions', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async () => {
      return new Response(
        JSON.stringify({
          items: [SAMPLE_MAP_ITEMS[0]],
          anchorPoint: SAMPLE_ANCHOR_POINT,
          dedupeStats: SAMPLE_DEDUPE_STATS,
          syncedAt: '2026-04-10T09:40:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. Permission denied shows notification and does not call /api/jobs
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((_ok: PositionCallback, errCb?: PositionErrorCallback) => {
          errCb?.({
            code: 1,
            message: 'Denied',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          });
        }),
      },
    });

    const { unmount } = render(
      <>
        <Notifications />
        <JobsMapView
          initialItems={SAMPLE_MAP_ITEMS}
          anchorPoint={SAMPLE_ANCHOR_POINT}
          dedupeStats={SAMPLE_DEDUPE_STATS}
          initialSyncedAt="2026-04-10T09:00:00.000Z"
        />
      </>
    );

    await user.click(screen.getByRole('button', { name: /Định vị thử nghiệm/i }));
    expect(await screen.findByText(/Chưa cấp quyền truy cập vị trí/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    unmount();

    // 2. Out-of-Hanoi GPS position fetches /api/jobs with lat/lng, renders warning Alert with 1-click actions
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success({
            coords: {
              latitude: 10.7769,
              longitude: 106.7009,
              accuracy: 30,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          });
        }),
      },
    });

    render(
      <>
        <Notifications />
        <JobsMapView
          initialItems={SAMPLE_MAP_ITEMS}
          anchorPoint={SAMPLE_ANCHOR_POINT}
          dedupeStats={SAMPLE_DEDUPE_STATS}
          initialSyncedAt="2026-04-10T09:00:00.000Z"
        />
      </>
    );

    await user.click(screen.getByRole('button', { name: /Định vị thử nghiệm/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/^\/api\/jobs\?.*lat=10\.7769.*lng=106\.7009/),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    expect(
      await screen.findByText(/Vị trí hiện tại của bạn nằm ngoài khu vực Hà Nội/i)
    ).toBeInTheDocument();

    // Clicking "Xem toàn Hà Nội" removes radiusKm from /api/jobs query
    await user.click(screen.getByRole('button', { name: /Xem toàn Hà Nội/i }));
    await waitFor(() => {
      const lastUrl = String(fetchMock.mock.calls.at(-1)?.[0] ?? '');
      expect(lastUrl).not.toContain('radiusKm=');
      expect(lastUrl).toContain('lat=10.7769');
    });

    // Clicking "Dùng điểm neo" switches back to anchor and omits lat/lng
    await user.click(screen.getByRole('button', { name: /Dùng điểm neo/i }));
    await waitFor(() => {
      const lastUrl = String(fetchMock.mock.calls.at(-1)?.[0] ?? '');
      expect(lastUrl).not.toContain('lat=');
      expect(lastUrl).not.toContain('lng=');
    });
    expect(screen.getByTestId('job-open-map-mock')).toHaveAttribute(
      'data-location-source',
      'anchor'
    );
  });

  it('MH-01 StrictMode: does not trigger redundant /api/jobs fetch on initial SSR mount without GPS', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(
      <StrictMode>
        <JobsMapView
          initialItems={SAMPLE_MAP_ITEMS}
          anchorPoint={SAMPLE_ANCHOR_POINT}
          dedupeStats={SAMPLE_DEDUPE_STATS}
          initialSyncedAt="2026-04-10T09:00:00.000Z"
        />
      </StrictMode>
    );

    await waitFor(() => {
      expect(screen.getByText('Danh sách việc làm (2)')).toBeInTheDocument();
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('MH-03 & MH-06 RSC: invokes notFound() without calling DB on malformed jobId UUID', async () => {
    await expect(JobDetailPage({ params: Promise.resolve({ jobId: 'bad-id' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );

    expect(mockNotFound).toHaveBeenCalledTimes(1);
    expect(mockRequireOnboardedUser).not.toHaveBeenCalled();
    expect(mockGetJobDetailById).not.toHaveBeenCalled();

    mockNotFound.mockClear();

    await expect(
      JobApplyPage({ params: Promise.resolve({ jobId: 'not-a-uuid' }) })
    ).rejects.toThrow('NEXT_NOT_FOUND');

    expect(mockNotFound).toHaveBeenCalledTimes(1);
    expect(mockRequireOnboardedUser).not.toHaveBeenCalled();
    expect(mockGetJobDetailById).not.toHaveBeenCalled();
  });

  it('MH-03: renders rating summary, filters by 4★, submits scam report, and opens prefilled PostComposerModal', async () => {
    const user = userEvent.setup();
    mockSubmitScamReportAction.mockResolvedValue({
      ok: true,
      data: { reportId: '77777777-7777-4777-8777-777777777777' },
    });

    render(
      <>
        <Notifications />
        <JobDetailView
          job={SAMPLE_JOB}
          company={SAMPLE_COMPANY}
          scheduleMatch={SAMPLE_SCHEDULE_MATCH}
          companyPosts={SAMPLE_POSTS}
          existingApplication={null}
          allCompanies={[SAMPLE_COMPANY, SAMPLE_COMPANY_2]}
          anchorZones={[SAMPLE_ANCHOR_ZONE]}
        />
      </>
    );

    // Rating summary and 4★ filter
    const ratingSection = screen.getByRole('region', { name: /Đánh giá sao từ cộng đồng/i });
    expect(within(ratingSection).getByText('4.5')).toBeInTheDocument();
    expect(within(ratingSection).getByText(/Tổng hợp từ 2 bài đánh giá/i)).toBeInTheDocument();
    expect(
      within(ratingSection).getByText('Môi trường thân thiện, trả lương đúng hẹn')
    ).toBeInTheDocument();
    expect(
      within(ratingSection).getByText('Lương 32k/h ổn định, cuối tuần khá đông khách')
    ).toBeInTheDocument();

    await user.click(within(ratingSection).getByRole('button', { name: /4 ★ \(1\)/i }));

    expect(
      within(ratingSection).queryByText('Môi trường thân thiện, trả lương đúng hẹn')
    ).not.toBeInTheDocument();
    expect(
      within(ratingSection).getByText('Lương 32k/h ổn định, cuối tuần khá đông khách')
    ).toBeInTheDocument();

    // Open ReportModal and submit via submitScamReportAction
    await user.click(screen.getByRole('button', { name: /Báo cáo lừa đảo/i }));
    const reportDialog = await screen.findByRole('dialog');
    await user.click(within(reportDialog).getByLabelText(/Yêu cầu đóng tiền đặt cọc/i));
    await user.type(
      within(reportDialog).getByLabelText(/Mô tả chi tiết tình huống/i),
      'Bắt đóng phí đồng phục 350.000đ ngay khi đến phỏng vấn.'
    );
    await user.click(within(reportDialog).getByRole('button', { name: /Gửi báo cáo ngay/i }));

    await waitFor(() => {
      expect(mockSubmitScamReportAction).toHaveBeenCalledWith({
        companyId: COMPANY_ID,
        jobId: JOB_ID,
        reasons: ['Yêu cầu đóng tiền đặt cọc / phí giữ chỗ / đồng phục'],
        details: 'Bắt đóng phí đồng phục 350.000đ ngay khi đến phỏng vấn.',
      });
    });

    // Edit history timeline uses deterministic Asia/Ho_Chi_Minh formatting (03:30Z -> 10:30 02/04/2026)
    expect(screen.getByText('10:30 02/04/2026')).toBeInTheDocument();

    // Open PostComposerModal prefilled with company.id
    await user.click(within(ratingSection).getByRole('button', { name: /Viết đánh giá công ty/i }));
    const composerDialog = await screen.findByRole('dialog');
    const companyInput = within(composerDialog).getByRole('combobox', {
      name: /Cơ sở/i,
    }) as HTMLInputElement;
    expect(companyInput.value).toBe(SAMPLE_COMPANY.name);
    expect(companyInput).toHaveAttribute('readonly');
  });

  it('MH-06: auto-fills profile, uploads CV via signed URL, submits application, and redirects to /profile?tab=history', async () => {
    const user = userEvent.setup();
    mockSubmitApplicationAction.mockResolvedValue({
      ok: true,
      data: { applicationId: '88888888-8888-4888-8888-888888888888' },
    });

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/uploads/sign') {
        return new Response(
          JSON.stringify({
            path: `${USER_ID}/cv-minh-anh.pdf`,
            signedUrl: 'https://storage.supabase.co/upload/signed/cv-minh-anh.pdf',
            token: 'tok-cv',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://storage.supabase.co/upload/signed/cv-minh-anh.pdf') {
        return new Response(null, { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <>
        <Notifications />
        <JobApplyView
          job={SAMPLE_JOB}
          company={SAMPLE_COMPANY}
          scheduleMatch={SAMPLE_SCHEDULE_MATCH}
          profile={SAMPLE_PROFILE}
          existingApplication={null}
        />
      </>
    );

    expect((screen.getByLabelText(/Họ và tên/i) as HTMLInputElement).value).toBe(
      SAMPLE_PROFILE.fullName
    );
    expect((screen.getByLabelText(/Trường học/i) as HTMLInputElement).value).toBe(
      SAMPLE_PROFILE.university
    );
    expect((screen.getByLabelText(/Số điện thoại/i) as HTMLInputElement).value).toBe(
      SAMPLE_PROFILE.phone
    );
    expect((screen.getByLabelText(/^Email/i) as HTMLInputElement).value).toBe(SAMPLE_PROFILE.email);
    expect(screen.getByText('Giao tiếp tốt')).toBeInTheDocument();

    // Pre-selected matching shift should be checked
    const matchingShiftCheckbox = screen.getByLabelText(
      SAMPLE_JOB.shifts[0].label
    ) as HTMLInputElement;
    expect(matchingShiftCheckbox.checked).toBe(true);

    // Select CV file via hidden file input backing Mantine FileInput
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();
    const cvFile = new File(['%PDF-1.4 fake cv content'], 'cv-minh-anh.pdf', {
      type: 'application/pdf',
    });
    await user.upload(fileInput!, cvFile);

    // Confirm terms and submit
    await user.click(screen.getByLabelText(/Tôi đã kiểm tra kỹ mức lương/i));
    await user.click(screen.getByRole('button', { name: /Gửi hồ sơ ứng tuyển/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/uploads/sign',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            bucket: 'application-cvs',
            fileName: 'cv-minh-anh.pdf',
            contentType: 'application/pdf',
            sizeBytes: cvFile.size,
          }),
        })
      );
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        'https://storage.supabase.co/upload/signed/cv-minh-anh.pdf',
        expect.objectContaining({
          method: 'PUT',
          headers: { 'Content-Type': 'application/pdf' },
          body: cvFile,
        })
      );
    });

    await waitFor(() => {
      expect(mockSubmitApplicationAction).toHaveBeenCalledWith({
        jobId: JOB_ID,
        selectedShiftIds: [SHIFT_1_ID],
        applicantName: SAMPLE_PROFILE.fullName,
        university: SAMPLE_PROFILE.university,
        phone: SAMPLE_PROFILE.phone,
        email: SAMPLE_PROFILE.email,
        introNote: SAMPLE_PROFILE.bio,
        attachmentPath: `${USER_ID}/cv-minh-anh.pdf`,
        attachmentName: 'cv-minh-anh.pdf',
        confirmedTerms: true,
      });
    });

    expect(mockRouter.push).toHaveBeenCalledWith('/profile?tab=history');
    expect(mockRouter.refresh).not.toHaveBeenCalled();
  });

  it('MH-01: renders neutral unreviewed badge, empty anchor banner, and supports configuring/clearing anchor point from modal (including switching back from GPS)', async () => {
    const user = userEvent.setup();
    const savedAnchor: StudentAnchorPoint = {
      label: 'Phòng trọ Cầu Giấy',
      lat: 21.0368,
      lng: 105.7825,
    };

    mockUpdateProfileAction
      .mockResolvedValueOnce({
        ok: true,
        data: { ...SAMPLE_PROFILE, anchorPoint: savedAnchor },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: { ...SAMPLE_PROFILE, anchorPoint: null },
      });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [SAMPLE_MAP_ITEMS[0]],
            anchorPoint: null,
            dedupeStats: SAMPLE_DEDUPE_STATS,
            syncedAt: '2026-04-10T10:00:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [SAMPLE_MAP_ITEMS[0]],
            anchorPoint: savedAnchor,
            dedupeStats: SAMPLE_DEDUPE_STATS,
            syncedAt: '2026-04-10T10:05:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: SAMPLE_MAP_ITEMS,
            anchorPoint: null,
            dedupeStats: SAMPLE_DEDUPE_STATS,
            syncedAt: '2026-04-10T10:10:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success({
            coords: {
              latitude: 21.01,
              longitude: 105.82,
              accuracy: 25,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          });
        }),
      },
    });

    const unreviewedCompany: Company = {
      ...SAMPLE_COMPANY_2,
      trustScore: 0,
      reviewCount: 0,
      mapVerified: false,
    };

    render(
      <>
        <Notifications />
        <JobsMapView
          initialItems={[
            {
              job: SAMPLE_JOB_2,
              company: unreviewedCompany,
              distanceKm: null,
              matchPercent: 0,
            },
          ]}
          anchorPoint={null}
          dedupeStats={{ expiredHiddenCount: 0, mergedDuplicatesCount: 0 }}
          initialSyncedAt="2026-04-06T08:00:00.000Z"
        />
      </>
    );

    expect(screen.getByText('Chưa có đánh giá')).toBeInTheDocument();
    expect(screen.queryByText(/NaN|0\.0 \(0 đánh giá\)/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa thiết lập điểm neo/i)).toBeInTheDocument();

    // Activate GPS first
    await user.click(screen.getByRole('button', { name: /Định vị thử nghiệm/i }));
    await waitFor(() => {
      expect(screen.getByTestId('job-open-map-mock')).toHaveAttribute(
        'data-location-source',
        'gps'
      );
    });

    // Open modal and save new anchor -> should switch back to 'anchor' and refetch without GPS lat/lng
    await user.click(screen.getByRole('button', { name: /Mở chọn neo thử nghiệm/i }));
    await user.click(screen.getByRole('button', { name: /Lưu neo thử nghiệm/i }));

    await waitFor(() => {
      expect(mockUpdateProfileAction).toHaveBeenCalledWith({ anchorPoint: savedAnchor });
    });
    await waitFor(() => {
      expect(screen.getByTestId('job-open-map-mock')).toHaveAttribute(
        'data-location-source',
        'anchor'
      );
      expect(screen.getByTestId('job-open-map-mock')).toHaveAttribute(
        'data-anchor-label',
        'Phòng trọ Cầu Giấy'
      );
    });
    const afterSaveUrl = String(fetchMock.mock.calls.at(-1)?.[0] ?? '');
    expect(afterSaveUrl).not.toContain('lat=');

    // Clear anchor -> returns to empty state and refetches
    await user.click(screen.getByRole('button', { name: /Mở chọn neo thử nghiệm/i }));
    await user.click(screen.getByRole('button', { name: /Xóa neo thử nghiệm/i }));
    await waitFor(() => {
      expect(mockUpdateProfileAction).toHaveBeenCalledWith({ anchorPoint: null });
    });
    await waitFor(() => {
      expect(screen.getByTestId('job-open-map-mock')).toHaveAttribute('data-anchor-label', '');
    });
  });

  it('MH-01 Perf: debounces rapid shift filter clicks into a single /api/jobs fetch', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async () => {
      return new Response(
        JSON.stringify({
          items: [SAMPLE_MAP_ITEMS[0]],
          anchorPoint: SAMPLE_ANCHOR_POINT,
          dedupeStats: SAMPLE_DEDUPE_STATS,
          syncedAt: '2026-04-10T10:15:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <JobsMapView
        initialItems={SAMPLE_MAP_ITEMS}
        anchorPoint={SAMPLE_ANCHOR_POINT}
        dedupeStats={SAMPLE_DEDUPE_STATS}
        initialSyncedAt="2026-04-10T09:00:00.000Z"
      />
    );

    await user.click(screen.getByRole('button', { name: /Mở bộ lọc/i }));
    await user.click(screen.getByText('Ca Sáng'));
    await user.click(screen.getByText('Ca Chiều'));
    await user.click(screen.getByText('Ca Tối'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const calledUrl = String(fetchMock.mock.calls[0]?.[0] ?? '');
    expect(calledUrl).toContain('periods=morning%2Cafternoon%2Cevening');
  });

  it('MH-01 Perf: skips duplicate /api/jobs fetch when initial GPS is within 100m of SSR anchorPoint', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success({
            coords: {
              latitude: SAMPLE_ANCHOR_POINT.lat + 0.0002,
              longitude: SAMPLE_ANCHOR_POINT.lng + 0.0002,
              accuracy: 15,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          });
        }),
      },
    });

    render(
      <JobsMapView
        initialItems={SAMPLE_MAP_ITEMS}
        anchorPoint={SAMPLE_ANCHOR_POINT}
        dedupeStats={SAMPLE_DEDUPE_STATS}
        initialSyncedAt="2026-04-10T09:00:00.000Z"
      />
    );

    await user.click(screen.getByRole('button', { name: /Định vị thử nghiệm/i }));

    await waitFor(() => {
      expect(screen.getByTestId('job-open-map-mock')).toHaveAttribute(
        'data-location-source',
        'gps'
      );
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
