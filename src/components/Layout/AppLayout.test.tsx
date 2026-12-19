import { act, render, screen, userEvent, waitFor } from '@test-utils';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MantineProvider, Text, type MantineColorSchemeManager } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import type { StudentProfile } from '@/domain/types';
import { cssVariablesResolver, theme } from '@/theme';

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

import { dispatchUnreadCountSync, subscribeProfileTabSync } from '@/lib/urlState';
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
  anchorPoint: {
    label: 'Đại học Bách khoa Hà Nội',
    lat: 21.0056,
    lng: 105.8431,
  },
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
    expect(mockRouter.refresh).not.toHaveBeenCalled();
  });

  it('hydrates AppLayout without recoverable errors when localStorage has dark color scheme', async () => {
    const ssrManager: MantineColorSchemeManager = {
      get: (defaultValue) => defaultValue,
      set: () => {},
      subscribe: () => {},
      unsubscribe: () => {},
      clear: () => {},
    };

    mockNavigation.pathname = '/';
    mockNavigation.search = '';
    window.localStorage.clear();

    const serverHtml = renderToString(
      <MantineProvider
        theme={theme}
        cssVariablesResolver={cssVariablesResolver}
        defaultColorScheme="auto"
        colorSchemeManager={ssrManager}
      >
        <ModalsProvider>
          <Notifications />
          <AppLayout profile={SAMPLE_PROFILE} unreadMessagesCount={2}>
            <Text>Nội dung trang chính</Text>
          </AppLayout>
        </ModalsProvider>
      </MantineProvider>
    );

    window.localStorage.setItem('mantine-color-scheme-value', 'dark');

    const container = document.createElement('div');
    container.innerHTML = serverHtml;
    document.body.appendChild(container);

    const onRecoverableError = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | null = null;

    try {
      await act(async () => {
        root = hydrateRoot(
          container,
          <MantineProvider
            theme={theme}
            cssVariablesResolver={cssVariablesResolver}
            defaultColorScheme="auto"
          >
            <ModalsProvider>
              <Notifications />
              <AppLayout profile={SAMPLE_PROFILE} unreadMessagesCount={2}>
                <Text>Nội dung trang chính</Text>
              </AppLayout>
            </ModalsProvider>
          </MantineProvider>,
          { onRecoverableError }
        );
      });

      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Đổi chế độ màu sáng tối' })).toBeInTheDocument();
    } finally {
      if (root) {
        await act(async () => {
          root?.unmount();
        });
      }
      container.remove();
      window.localStorage.clear();
    }
  });

  it('updates unread badge immediately via CustomEvent and switches /profile menu tabs via replaceState without RSC navigation', async () => {
    const user = userEvent.setup();
    renderLayout({ pathname: '/profile', search: 'tab=schedule', unreadMessagesCount: 3 });

    expect(screen.getAllByText('3').length).toBeGreaterThanOrEqual(1);
    act(() => {
      dispatchUnreadCountSync(0);
    });
    expect(screen.queryByText('3')).not.toBeInTheDocument();

    const tabListener = vi.fn();
    const unsubscribe = subscribeProfileTabSync(tabListener);
    try {
      await user.click(screen.getByRole('button', { name: 'Tài khoản người dùng' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Lịch sử hoạt động' }));
      expect(tabListener).toHaveBeenCalledWith('history');
      expect(window.location.pathname + window.location.search).toBe('/profile?tab=history');
    } finally {
      unsubscribe();
    }
  });
});
