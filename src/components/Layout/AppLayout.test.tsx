import { render, screen, userEvent, waitFor } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Text } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import type { StudentProfile } from '@/domain/types';

const mockRouter = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
}));

const mockNavigation = vi.hoisted(() => ({
  pathname: '/',
  search: '',
}));

const mockSignOutAction = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  usePathname: () => mockNavigation.pathname,
  useSearchParams: () => new URLSearchParams(mockNavigation.search),
  useRouter: () => mockRouter,
}));

vi.mock('@/server/actions/auth', () => ({
  signOutAction: mockSignOutAction,
}));

import { AppLayout } from './AppLayout';

const SAMPLE_PROFILE: StudentProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  fullName: 'Nguyễn Minh Anh',
  university: 'Đại học Bách khoa Hà Nội',
  major: 'Khoa học Máy tính',
  yearLabel: 'Năm 3',
  phone: '0901234567',
  email: 'minhanh@sis.hust.edu.vn',
  skills: ['Giao tiếp', 'Tiếng Anh'],
  bio: 'Sinh viên năm 3 tìm việc bán thời gian linh hoạt.',
  reputationPoints: 125,
  verifiedStudent: true,
  anchorZoneId: 'zone-bach-khoa-hn',
  scheduleSetupCompleted: true,
};

function renderLayout(options?: {
  pathname?: string;
  search?: string;
  unreadMessagesCount?: number;
}) {
  window.localStorage.clear();
  mockNavigation.pathname = options?.pathname ?? '/';
  mockNavigation.search = options?.search ?? '';

  return render(
    <ModalsProvider>
      <Notifications />
      <AppLayout profile={SAMPLE_PROFILE} unreadMessagesCount={options?.unreadMessagesCount ?? 0}>
        <Text>Nội dung trang chính</Text>
      </AppLayout>
    </ModalsProvider>
  );
}

describe('AppLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSignOutAction.mockResolvedValue({ ok: true, data: undefined });
  });

  it('removes the sidebar profile Paper card, omits demo reset button, and keeps navigation links', () => {
    renderLayout({ pathname: '/', unreadMessagesCount: 3 });

    expect(screen.queryByText('Đã đăng nhập')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Khôi phục dữ liệu mẫu/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Khôi phục dữ liệu mẫu/i)).not.toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Bản đồ việc làm' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Mạng xã hội' })).toHaveAttribute('href', '/community');
    expect(screen.getByRole('link', { name: 'Nhắn tin' })).toHaveAttribute('href', '/messages');
    expect(screen.getAllByRole('link', { name: 'Hồ sơ' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Nội dung trang chính')).toBeInTheDocument();
  });

  it('opens topbar user menu with profile, schedule, history and logout actions', async () => {
    const user = userEvent.setup();
    renderLayout({ pathname: '/' });

    await user.click(screen.getByRole('button', { name: 'Tài khoản người dùng' }));

    expect(await screen.findByText('Nguyễn Minh Anh')).toBeInTheDocument();
    expect(screen.getByText('Đại học Bách khoa Hà Nội')).toBeInTheDocument();
    expect(screen.getByText('Đã đăng nhập')).toBeInTheDocument();
    expect(screen.getByText(/125đ uy tín/i)).toBeInTheDocument();

    expect(screen.getByRole('menuitem', { name: 'Hồ sơ' })).toHaveAttribute('href', '/profile');
    expect(screen.getByRole('menuitem', { name: 'Lịch rảnh' })).toHaveAttribute(
      'href',
      '/profile?tab=schedule'
    );
    expect(screen.getByRole('menuitem', { name: 'Lịch sử hoạt động' })).toHaveAttribute(
      'href',
      '/profile?tab=history'
    );
    expect(screen.getByRole('menuitem', { name: 'Đăng xuất' })).toBeInTheDocument();
  });

  it('toggles desktop sidebar mini-rail state and persists to localStorage', async () => {
    const user = userEvent.setup();
    renderLayout({ pathname: '/' });

    const collapseBtn = screen.getByRole('button', { name: 'Thu gọn thanh điều hướng' });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    expect(collapseBtn.closest('nav')).toBeInTheDocument();

    await user.click(collapseBtn);

    const expandBtn = screen.getByRole('button', { name: 'Mở rộng thanh điều hướng' });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: 'Bản đồ việc làm' })).toHaveAttribute('data-collapsed');
    expect(window.localStorage.getItem('svjob_sidebar_collapsed_v1')).toBe('true');

    await user.click(expandBtn);
    expect(screen.getByRole('button', { name: 'Thu gọn thanh điều hướng' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(window.localStorage.getItem('svjob_sidebar_collapsed_v1')).toBe('false');
  });

  it('calls signOutAction and redirects to /login when clicking Đăng xuất', async () => {
    const user = userEvent.setup();
    renderLayout({ pathname: '/' });

    await user.click(screen.getByRole('button', { name: 'Tài khoản người dùng' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Đăng xuất' }));

    await waitFor(() => {
      expect(mockSignOutAction).toHaveBeenCalledTimes(1);
    });
    expect(mockRouter.replace).toHaveBeenCalledWith('/login');
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  });
});
