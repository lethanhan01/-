import { act, render, screen, userEvent, waitFor } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Box, Button } from '@mantine/core';
import { Notifications, notifications } from '@mantine/notifications';
import { createEmptyBusyMap } from '@/domain/scheduleParser';
import {
  type ApplicationRecord,
  type BusyBlockInput,
  type BusyScheduleMap,
  type CommunityPost,
  type StudentAnchorPoint,
  type StudentProfile,
} from '@/domain/types';
import { dispatchProfileTabSync } from '@/lib/urlState';

const mockRouter = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
}));

const mockUpdateProfileAction = vi.hoisted(() => vi.fn());
const mockSaveBusyScheduleAction = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

vi.mock('@/server/actions/profile', () => ({
  updateProfileAction: mockUpdateProfileAction,
  saveBusyScheduleAction: mockSaveBusyScheduleAction,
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
      <Box data-testid="mock-profile-anchor-modal">
        <Button
          type="button"
          onClick={() => {
            void onSave({
              label: 'Phòng trọ Ngõ Tự Do',
              lat: 21.0021,
              lng: 105.8452,
            });
          }}
        >
          Lưu điểm neo hồ sơ
        </Button>
        {initialValue && onClear ? (
          <Button
            type="button"
            onClick={() => {
              void onClear();
            }}
          >
            Xóa điểm neo hồ sơ
          </Button>
        ) : null}
        <Button type="button" onClick={onClose}>
          Đóng modal hồ sơ
        </Button>
      </Box>
    ) : null,
}));

import { ProfileScheduleView } from './ProfileScheduleView';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const APP_1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const APP_2_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab';
const JOB_1_ID = '33333333-3333-4333-8333-333333333333';
const COMPANY_1_ID = '22222222-2222-4222-8222-222222222222';
const POST_1_ID = '55555555-5555-4555-8555-555555555555';

const SAMPLE_PROFILE: StudentProfile = {
  id: USER_ID,
  fullName: 'Nguyễn Minh Anh',
  university: 'Đại học Bách khoa Hà Nội',
  major: 'Khoa học Máy tính',
  yearLabel: 'Năm 3',
  phone: '0912345678',
  email: 'minhanh@sis.hust.edu.vn',
  skills: ['Giao tiếp tốt', 'Tiếng Anh cơ bản'],
  bio: 'Sinh viên năm 3 tìm việc bán thời gian linh hoạt.',
  reputationPoints: 45,
  verifiedStudent: true,
  anchorPoint: {
    label: 'Đại học Bách khoa Hà Nội',
    lat: 21.0056,
    lng: 105.8431,
  },
  scheduleSetupCompleted: true,
};

const SAMPLE_APPLICATIONS: ApplicationRecord[] = [
  {
    id: APP_1_ID,
    jobId: JOB_1_ID,
    companyId: COMPANY_1_ID,
    jobTitle: 'Barista & Phục vụ Part-time',
    companyName: 'Highlands Coffee Tạ Quang Bửu',
    selectedShiftIds: ['shift-1'],
    selectedShiftLabels: ['Ca Tối T2-T4-T6 (18:00 - 22:00)'],
    applicantName: SAMPLE_PROFILE.fullName,
    university: SAMPLE_PROFILE.university,
    phone: SAMPLE_PROFILE.phone,
    email: SAMPLE_PROFILE.email,
    introNote: 'Em có thể đi làm ngay.',
    attachmentPath: `${USER_ID}/cv-minh-anh.pdf`,
    attachmentName: 'cv-minh-anh.pdf',
    confirmedTerms: true,
    submittedAt: '2026-04-05T03:30:00.000Z',
    status: 'submitted',
  },
  {
    id: APP_2_ID,
    jobId: JOB_1_ID,
    companyId: COMPANY_1_ID,
    jobTitle: 'Thu ngân ca cuối tuần',
    companyName: 'Circle K Giải Phóng',
    selectedShiftIds: ['shift-2'],
    selectedShiftLabels: ['Ca Cuối tuần T7-CN (08:30 - 12:30)'],
    applicantName: SAMPLE_PROFILE.fullName,
    university: SAMPLE_PROFILE.university,
    phone: SAMPLE_PROFILE.phone,
    email: SAMPLE_PROFILE.email,
    introNote: '',
    attachmentPath: null,
    attachmentName: null,
    confirmedTerms: true,
    submittedAt: '2026-04-06T08:00:00.000Z',
    status: 'reviewing',
  },
];

const SAMPLE_MY_POSTS: CommunityPost[] = [
  {
    id: POST_1_ID,
    type: 'review',
    companyId: COMPANY_1_ID,
    authorId: USER_ID,
    authorName: SAMPLE_PROFILE.fullName,
    authorUniversity: SAMPLE_PROFILE.university,
    authorReputationPoints: SAMPLE_PROFILE.reputationPoints,
    verifiedWorker: true,
    interviewedOnly: false,
    title: 'Trải nghiệm ca tối gần Bách Khoa',
    content: 'Quản lý thân thiện, lương trả đúng hẹn cuối tháng.',
    evidenceImages: [],
    helpfulCount: 7,
    helpfulByMe: false,
    createdAt: '2026-04-04T09:00:00.000Z',
    comments: [],
  },
];

describe('ProfileScheduleView (MH-02)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifications.clean();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps email readOnly, edits fullName & university, and calls updateProfileAction', async () => {
    const user = userEvent.setup();
    const updatedProfile: StudentProfile = {
      ...SAMPLE_PROFILE,
      fullName: 'Nguyễn Minh Quân',
      university: 'Đại học Kinh tế Quốc dân',
    };
    mockUpdateProfileAction.mockResolvedValue({ ok: true, data: updatedProfile });

    render(
      <>
        <Notifications />
        <ProfileScheduleView
          profile={SAMPLE_PROFILE}
          initialBusySchedule={createEmptyBusyMap()}
          applications={SAMPLE_APPLICATIONS}
          myPosts={SAMPLE_MY_POSTS}
          initialTab="profile"
        />
      </>
    );

    const emailInput = screen.getByLabelText(/^Email/i) as HTMLInputElement;
    expect(emailInput).toHaveAttribute('readonly');
    expect(emailInput.value).toBe('minhanh@sis.hust.edu.vn');

    const fullNameInput = screen.getByLabelText(/Họ và tên/i);
    await user.clear(fullNameInput);
    await user.type(fullNameInput, 'Nguyễn Minh Quân');

    const universityInput = screen.getByLabelText(/Trường Đại học \/ Cao đẳng/i);
    await user.clear(universityInput);
    await user.type(universityInput, 'Đại học Kinh tế Quốc dân');

    await user.click(screen.getByRole('button', { name: /^Lưu$/i }));

    await waitFor(() => {
      expect(mockUpdateProfileAction).toHaveBeenCalledWith({
        fullName: 'Nguyễn Minh Quân',
        university: 'Đại học Kinh tế Quốc dân',
        major: SAMPLE_PROFILE.major,
        yearLabel: SAMPLE_PROFILE.yearLabel,
        phone: SAMPLE_PROFILE.phone,
        skills: SAMPLE_PROFILE.skills,
        bio: SAMPLE_PROFILE.bio,
      });
    });

    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Đã lưu hồ sơ chuẩn/i)).toBeInTheDocument();
  });

  it('displays anchor point status on profile tab and updates or clears anchorPoint via AnchorPointModal', async () => {
    const user = userEvent.setup();
    const savedAnchor: StudentAnchorPoint = {
      label: 'Phòng trọ Ngõ Tự Do',
      lat: 21.0021,
      lng: 105.8452,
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

    render(
      <>
        <Notifications />
        <ProfileScheduleView
          profile={{ ...SAMPLE_PROFILE, anchorPoint: null }}
          initialBusySchedule={createEmptyBusyMap()}
          applications={SAMPLE_APPLICATIONS}
          myPosts={SAMPLE_MY_POSTS}
          initialTab="profile"
        />
      </>
    );

    expect(screen.getByText(/Chưa thiết lập điểm neo/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Đặt điểm neo/i }));
    await user.click(screen.getByRole('button', { name: /Lưu điểm neo hồ sơ/i }));

    await waitFor(() => {
      expect(mockUpdateProfileAction).toHaveBeenCalledWith({ anchorPoint: savedAnchor });
    });
    expect(await screen.findByText('Phòng trọ Ngõ Tự Do')).toBeInTheDocument();
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Đổi điểm neo/i }));
    await user.click(screen.getByRole('button', { name: /Xóa điểm neo hồ sơ/i }));

    await waitFor(() => {
      expect(mockUpdateProfileAction).toHaveBeenCalledWith({ anchorPoint: null });
    });
    expect(await screen.findByText(/Chưa thiết lập điểm neo/i)).toBeInTheDocument();
    expect(mockRouter.refresh).toHaveBeenCalledTimes(2);
  });

  it('adds minute-precision busy range, omits sample timetable button, and parses uploaded CSV via saveBusyScheduleAction', async () => {
    const user = userEvent.setup();
    mockSaveBusyScheduleAction.mockResolvedValue({ ok: true, data: { blockCount: 1 } });

    const initialBusy: BusyScheduleMap = createEmptyBusyMap();

    render(
      <>
        <Notifications />
        <ProfileScheduleView
          profile={SAMPLE_PROFILE}
          initialBusySchedule={initialBusy}
          applications={SAMPLE_APPLICATIONS}
          myPosts={SAMPLE_MY_POSTS}
          initialTab="profile"
        />
      </>
    );

    await user.click(screen.getByRole('tab', { name: /Thời khóa biểu & Giờ rảnh/i }));
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe('?tab=schedule');
    expect(screen.queryByRole('button', { name: /Nạp nhanh TKB mẫu/i })).not.toBeInTheDocument();

    const tuesdayHeader = screen.getByRole('button', {
      name: /Chọn ngày Thứ 3 để chỉnh sửa giờ bận/i,
    });
    await user.click(tuesdayHeader);
    expect(tuesdayHeader).toHaveAttribute('aria-pressed', 'true');

    // Default inputs are 07:20 -> 08:30 (440 -> 510) on the selected day
    await user.click(screen.getByRole('button', { name: /Thêm giờ bận/i }));

    await waitFor(() => {
      expect(mockSaveBusyScheduleAction).toHaveBeenCalledWith([
        { weekday: 'tue', startMinute: 440, endMinute: 510 },
      ]);
    });

    // Upload a real CSV file via Dropzone file input and apply
    mockSaveBusyScheduleAction.mockResolvedValueOnce({ ok: true, data: { blockCount: 2 } });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();
    const csvContent = ['T2,07:00,11:00,Cấu trúc dữ liệu', 'T3,13:00,17:00,Cơ sở dữ liệu'].join(
      '\n'
    );
    const csvFile = new File([csvContent], 'tkb.csv', { type: 'text/csv' });
    Object.defineProperty(csvFile, 'text', {
      value: async () => csvContent,
    });
    await user.upload(fileInput!, csvFile);

    expect(await screen.findByText(/Kết quả đọc thời khóa biểu/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Áp dụng vào lưới tuần/i }));

    await waitFor(() => {
      expect(mockSaveBusyScheduleAction).toHaveBeenCalledTimes(2);
      expect(mockSaveBusyScheduleAction).toHaveBeenLastCalledWith(
        expect.arrayContaining([
          { weekday: 'mon', startMinute: 420, endMinute: 660 },
          { weekday: 'tue', startMinute: 780, endMinute: 1020 },
        ])
      );
    });

    // Reject image uploads (no simulated OCR)
    const imageFile = new File(['fake-png'], 'tkb.png', { type: 'image/png' });
    await user.upload(fileInput!, imageFile);
    expect(screen.queryByText(/Kết quả đọc thời khóa biểu/i)).not.toBeInTheDocument();
    expect(mockSaveBusyScheduleAction).toHaveBeenCalledTimes(2);
  });

  it('displays history with deterministic dates and fetches signed CV URL via /api/uploads/cv-url', async () => {
    const user = userEvent.setup();
    const openMock = vi.fn();
    vi.stubGlobal('open', openMock);

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          signedUrl: 'https://storage.supabase.co/signed/cv-minh-anh.pdf',
          fileName: 'cv-minh-anh.pdf',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <>
        <Notifications />
        <ProfileScheduleView
          profile={SAMPLE_PROFILE}
          initialBusySchedule={createEmptyBusyMap()}
          applications={SAMPLE_APPLICATIONS}
          myPosts={SAMPLE_MY_POSTS}
          initialTab="history"
        />
      </>
    );

    // 2026-04-05T03:30:00.000Z in Asia/Ho_Chi_Minh is 10:30 05/04/2026
    expect(screen.getByText(/10:30 05\/04\/2026/)).toBeInTheDocument();

    const cvButtons = screen.getAllByRole('button', { name: /Xem CV/i });
    expect(cvButtons).toHaveLength(1);

    await user.click(cvButtons[0]);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/uploads/cv-url?applicationId=${encodeURIComponent(APP_1_ID)}`,
        expect.objectContaining({ cache: 'no-store' })
      );
    });

    expect(openMock).toHaveBeenCalledWith(
      'https://storage.supabase.co/signed/cv-minh-anh.pdf',
      '_blank',
      'noopener,noreferrer'
    );

    expect(screen.getByRole('link', { name: /Mở bài viết/i })).toHaveAttribute(
      'href',
      `/community?postId=${POST_1_ID}`
    );
  });

  it('hydrates from compact initialBusyBlocks and syncs tab changes from AppLayout menu events without router.replace', async () => {
    const compactBlocks: BusyBlockInput[] = [{ weekday: 'mon', startMinute: 480, endMinute: 600 }];

    render(
      <ProfileScheduleView
        profile={SAMPLE_PROFILE}
        initialBusyBlocks={compactBlocks}
        applications={SAMPLE_APPLICATIONS}
        myPosts={SAMPLE_MY_POSTS}
        initialTab="schedule"
      />
    );

    expect(screen.getByText('08:00 - 10:00')).toBeInTheDocument();

    act(() => {
      dispatchProfileTabSync('history');
    });

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Lịch sử hoạt động/i })).toHaveAttribute(
        'aria-selected',
        'true'
      );
    });
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
