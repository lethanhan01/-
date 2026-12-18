import { render, screen, userEvent, waitFor } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Notifications, notifications } from '@mantine/notifications';
import { createEmptyBusyMap } from '@/domain/scheduleParser';
import type { StudentProfile } from '@/domain/types';

const TEST_UNIVERSITY = 'Đại học Bách khoa Hà Nội';

const mockRouter = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
}));

const mockSignInAction = vi.hoisted(() => vi.fn());
const mockSignUpAction = vi.hoisted(() => vi.fn());
const mockCompleteScheduleSetupAction = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

vi.mock('@/server/actions/auth', () => ({
  signInAction: mockSignInAction,
  signUpAction: mockSignUpAction,
  completeScheduleSetupAction: mockCompleteScheduleSetupAction,
}));

import { ScheduleSetupView } from '@/features/onboarding/ScheduleSetupView';
import { AuthView } from './AuthView';

const SAMPLE_PROFILE: StudentProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  fullName: 'Lê Minh Tuấn',
  university: TEST_UNIVERSITY,
  major: 'Công nghệ thông tin',
  yearLabel: 'Năm 2',
  phone: '0909888777',
  email: 'tuan@sis.hust.edu.vn',
  skills: [],
  bio: '',
  reputationPoints: 0,
  verifiedStudent: true,
  anchorZoneId: 'zone-bach-khoa-hn',
  scheduleSetupCompleted: false,
};

function renderAuthView(props?: Parameters<typeof AuthView>[0]) {
  return render(
    <>
      <Notifications />
      <AuthView {...props} />
    </>
  );
}

function renderScheduleSetupView(profile: StudentProfile = SAMPLE_PROFILE) {
  return render(
    <>
      <Notifications />
      <ScheduleSetupView profile={profile} initialBusySchedule={createEmptyBusyMap()} />
    </>
  );
}

async function fillRegistrationForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Họ và tên/i), 'Lê Minh Tuấn');
  await user.type(screen.getByLabelText(/^Email/i), 'tuan@sis.hust.edu.vn');
  await user.type(screen.getByLabelText(/Số điện thoại/i), '0909888777');
  await user.type(screen.getByLabelText(/Trường đại học/i), 'Đại học Kinh tế Quốc dân');
  await user.type(screen.getByLabelText(/Ngành học/i), 'Công nghệ thông tin');
  await user.type(screen.getByLabelText(/^Mật khẩu/i), '123456');
  await user.type(screen.getByLabelText(/Nhập lại mật khẩu/i), '123456');
  await user.click(screen.getByLabelText(/Tôi cam kết đánh giá trung thực/i));
}

describe('AuthView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifications.clean();
  });

  it('validates empty email and displays server error from signInAction', async () => {
    const user = userEvent.setup();
    mockSignInAction.mockResolvedValue({
      ok: false,
      error: 'Email hoặc mật khẩu không chính xác.',
    });

    renderAuthView({ defaultTab: 'login' });

    await user.click(screen.getByRole('button', { name: /^Đăng nhập$/i }));
    expect(screen.getByText(/Vui lòng nhập đúng định dạng email/i)).toBeInTheDocument();
    expect(mockSignInAction).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Email sinh viên/i), 'minhanh@hcmut.edu.vn');
    await user.type(screen.getByLabelText(/Mật khẩu/i), 'wrongpass');
    await user.click(screen.getByRole('button', { name: /^Đăng nhập$/i }));

    await waitFor(() => {
      expect(mockSignInAction).toHaveBeenCalledWith({
        email: 'minhanh@hcmut.edu.vn',
        password: 'wrongpass',
      });
    });

    expect(await screen.findByText('Email hoặc mật khẩu không chính xác.')).toBeInTheDocument();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('passes returnTo to signInAction and redirects on successful login', async () => {
    const user = userEvent.setup();
    mockSignInAction.mockResolvedValue({
      ok: true,
      data: { redirectTo: '/community?tab=review' },
    });

    renderAuthView({ defaultTab: 'login', returnTo: '/community?tab=review' });

    await user.type(screen.getByLabelText(/Email sinh viên/i), 'minhanh@hcmut.edu.vn');
    await user.type(screen.getByLabelText(/Mật khẩu/i), '123456');
    await user.click(screen.getByRole('button', { name: /^Đăng nhập$/i }));

    await waitFor(() => {
      expect(mockSignInAction).toHaveBeenCalledWith({
        email: 'minhanh@hcmut.edu.vn',
        password: '123456',
        returnTo: '/community?tab=review',
      });
    });

    expect(mockRouter.replace).toHaveBeenCalledWith('/community?tab=review');
    expect(mockRouter.refresh).not.toHaveBeenCalled();
  });

  it('displays error alert when authError is auth_callback_failed', () => {
    renderAuthView({ defaultTab: 'login', authError: 'auth_callback_failed' });

    expect(
      screen.getByText(/Liên kết xác nhận email không hợp lệ hoặc đã hết hạn/i)
    ).toBeInTheDocument();
  });

  it('renders Trường đại học as an editable empty text input on register tab', async () => {
    const user = userEvent.setup();
    renderAuthView({ defaultTab: 'login' });

    await user.click(screen.getByRole('tab', { name: /Đăng ký tài khoản/i }));

    const universityInput = screen.getByLabelText(/Trường đại học/i) as HTMLInputElement;
    expect(universityInput.value).toBe('');
    expect(universityInput).not.toHaveAttribute('readonly');
  });

  it('redirects to /schedule/setup when signUpAction returns requiresEmailConfirmation=false', async () => {
    const user = userEvent.setup();
    mockSignUpAction.mockResolvedValue({
      ok: true,
      data: {
        requiresEmailConfirmation: false,
        redirectTo: '/schedule/setup',
      },
    });

    renderAuthView({ defaultTab: 'register' });
    await fillRegistrationForm(user);
    await user.click(screen.getByRole('button', { name: /^Tạo tài khoản$/i }));

    await waitFor(() => {
      expect(mockSignUpAction).toHaveBeenCalledWith({
        fullName: 'Lê Minh Tuấn',
        email: 'tuan@sis.hust.edu.vn',
        phone: '0909888777',
        university: 'Đại học Kinh tế Quốc dân',
        major: 'Công nghệ thông tin',
        yearLabel: 'Năm 1',
        password: '123456',
      });
    });

    expect(mockRouter.replace).toHaveBeenCalledWith('/schedule/setup');
    expect(mockRouter.refresh).not.toHaveBeenCalled();
  });

  it('renders email confirmation panel and does not redirect when signUpAction returns requiresEmailConfirmation=true', async () => {
    const user = userEvent.setup();
    mockSignUpAction.mockResolvedValue({
      ok: true,
      data: {
        requiresEmailConfirmation: true,
      },
      message: 'Vui lòng kiểm tra hộp thư email để xác nhận tài khoản trước khi đăng nhập.',
    });

    renderAuthView({ defaultTab: 'register' });
    await fillRegistrationForm(user);
    await user.click(screen.getByRole('button', { name: /^Tạo tài khoản$/i }));

    expect(
      await screen.findByText('Kiểm tra hộp thư email để xác nhận tài khoản')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Vui lòng kiểm tra hộp thư email để xác nhận tài khoản trước khi đăng nhập.')
    ).toBeInTheDocument();
    expect(screen.getByText(/tuan@sis\.hust\.edu\.vn/i)).toBeInTheDocument();
    expect(mockRouter.replace).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Quay lại đăng nhập/i }));
    expect(await screen.findByLabelText(/Email sinh viên/i)).toBeInTheDocument();
  });
});

describe('ScheduleSetupView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifications.clean();
  });

  it('adds two busy ranges, submits normalized blocks to completeScheduleSetupAction, and redirects to /', async () => {
    const user = userEvent.setup();
    mockCompleteScheduleSetupAction.mockResolvedValue({
      ok: true,
      data: { redirectTo: '/' },
    });

    renderScheduleSetupView();

    expect(screen.getByRole('heading', { name: /Thiết lập lịch rảnh/i })).toBeInTheDocument();
    expect(screen.getByText(/Lê Minh Tuấn/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Ngày$/i)).not.toBeInTheDocument();

    const tuesdayCard = screen.getByRole('button', { name: /Chọn ngày Thứ 3 để chỉnh sửa/i });
    await user.click(tuesdayCard);
    expect(tuesdayCard).toHaveAttribute('aria-pressed', 'true');

    // Default range is 07:20 - 08:30
    await user.click(screen.getByRole('button', { name: /Thêm khung giờ bận/i }));
    expect(screen.getByText('07:20 - 08:30')).toBeInTheDocument();

    // Add a second range on Wednesday: 13:30 - 15:30
    const startInput = screen.getByLabelText(/Giờ bắt đầu/i);
    const endInput = screen.getByLabelText(/Giờ kết thúc/i);
    await user.clear(startInput);
    await user.type(startInput, '13:30');
    await user.clear(endInput);
    await user.type(endInput, '15:30');
    await user.click(screen.getByRole('button', { name: /Chọn ngày Thứ 4 để chỉnh sửa/i }));
    await user.click(screen.getByRole('button', { name: /Thêm khung giờ bận/i }));
    expect(screen.getByText('13:30 - 15:30')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Lưu lịch và truy cập/i }));

    await waitFor(() => {
      expect(mockCompleteScheduleSetupAction).toHaveBeenCalledWith([
        { weekday: 'tue', startMinute: 440, endMinute: 510 },
        { weekday: 'wed', startMinute: 810, endMinute: 930 },
      ]);
    });

    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(mockRouter.refresh).not.toHaveBeenCalled();
  });

  it('allows submission when no busy ranges have been added (free all week)', async () => {
    const user = userEvent.setup();
    renderScheduleSetupView();

    await user.click(screen.getByRole('button', { name: /Lưu lịch và truy cập/i }));

    await waitFor(() => {
      expect(mockCompleteScheduleSetupAction).toHaveBeenCalledWith([]);
    });
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
