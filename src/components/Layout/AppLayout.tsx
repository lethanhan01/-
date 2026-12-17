'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  IconCalendarTime,
  IconHelp,
  IconHistory,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLogout,
  IconMapPin,
  IconMessageCircle,
  IconMoon,
  IconShieldCheck,
  IconSun,
  IconUser,
  IconUsers,
} from '@tabler/icons-react';
import {
  ActionIcon,
  AppShell,
  Avatar,
  Badge,
  Box,
  Button,
  Group,
  Menu,
  NavLink,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
  useMantineColorScheme,
} from '@mantine/core';
import { useLocalStorage } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { REPUTATION_TOOLTIP } from '@/domain/jobLogic';
import type { StudentProfile } from '@/domain/types';
import { signOutAction } from '@/server/actions/auth';
import classes from './AppLayout.module.css';

export interface AppLayoutProps {
  profile: StudentProfile;
  unreadMessagesCount: number;
  children: ReactNode;
}

const NAV_ITEMS = [
  { label: 'Bản đồ việc làm', shortLabel: 'Bản đồ', href: '/', icon: IconMapPin },
  {
    label: 'Mạng xã hội',
    shortLabel: 'Cộng đồng',
    href: '/community',
    icon: IconUsers,
  },
  {
    label: 'Nhắn tin',
    shortLabel: 'Nhắn tin',
    href: '/messages',
    icon: IconMessageCircle,
  },
  {
    label: 'Hồ sơ',
    shortLabel: 'Hồ sơ',
    href: '/profile',
    icon: IconUser,
  },
] as const;

const PROFILE_MENU_ITEMS = [
  { tab: 'profile', href: '/profile', label: 'Hồ sơ', icon: IconUser },
  { tab: 'schedule', href: '/profile?tab=schedule', label: 'Lịch rảnh', icon: IconCalendarTime },
  { tab: 'history', href: '/profile?tab=history', label: 'Lịch sử hoạt động', icon: IconHistory },
] as const;

function isRouteActive(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/' || pathname.startsWith('/jobs');
  }
  return pathname.startsWith(href);
}

function resolveProfileTab(pathname: string, tabParam: string | null): string | null {
  if (!pathname.startsWith('/profile')) {
    return null;
  }
  return tabParam || 'profile';
}

export function AppLayout({ profile, unreadMessagesCount, children }: Readonly<AppLayoutProps>) {
  const pathname = usePathname() ?? '/';
  const searchParams = useSearchParams();
  const router = useRouter();
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const [sidebarCollapsed, setSidebarCollapsed] = useLocalStorage<boolean>({
    key: 'svjob_sidebar_collapsed_v1',
    defaultValue: false,
  });
  const [isSigningOut, setIsSigningOut] = useState(false);

  const displayName = profile.fullName;
  const displayUniversity = profile.university;
  const avatarInitial = displayName.trim().slice(0, 1).toUpperCase() || 'U';
  const currentProfileTab = resolveProfileTab(pathname, searchParams?.get('tab') ?? null);
  const isDark = colorScheme === 'dark';

  const handleLogout = async () => {
    if (isSigningOut) {
      return;
    }
    setIsSigningOut(true);
    try {
      const result = await signOutAction();
      if (!result.ok) {
        notifications.show({
          title: 'Đăng xuất thất bại',
          message: result.error,
          color: 'danger',
        });
        return;
      }
      router.replace('/login');
      router.refresh();
    } catch {
      notifications.show({
        title: 'Đăng xuất thất bại',
        message: 'Không thể đăng xuất lúc này. Vui lòng thử lại.',
        color: 'danger',
      });
    } finally {
      setIsSigningOut(false);
    }
  };

  const toggleSidebarLabel = sidebarCollapsed
    ? 'Mở rộng thanh điều hướng'
    : 'Thu gọn thanh điều hướng';

  const unreadBadgeLabel = unreadMessagesCount > 99 ? '99+' : String(unreadMessagesCount);

  return (
    <AppShell
      header={{ height: 62 }}
      navbar={{
        width: sidebarCollapsed ? 68 : 248,
        breakpoint: 'sm',
        collapsed: { mobile: true },
      }}
      padding="md"
      transitionDuration={200}
      transitionTimingFunction="ease"
    >
      <AppShell.Header px="md">
        <Group h="100%" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <Button
              component={Link}
              href="/"
              variant="subtle"
              color="brand"
              px="xs"
              leftSection={<IconShieldCheck size={22} />}
            >
              <Text fw={700} size="md">
                PartTime Tin Cậy
              </Text>
            </Button>
          </Group>

          <Group gap="xs" wrap="nowrap">
            <Tooltip label={isDark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}>
              <ActionIcon
                variant="default"
                size="md"
                aria-label="Đổi chế độ màu sáng tối"
                onClick={() => toggleColorScheme()}
              >
                {isDark ? <IconSun size={17} /> : <IconMoon size={17} />}
              </ActionIcon>
            </Tooltip>

            <Menu position="bottom-end" width={250} shadow="md">
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="brand"
                  radius="xl"
                  size="lg"
                  aria-label="Tài khoản người dùng"
                >
                  <Avatar size="sm" radius="xl" color="brand">
                    {avatarInitial}
                  </Avatar>
                </ActionIcon>
              </Menu.Target>

              <Menu.Dropdown>
                <Menu.Label>
                  <Stack gap={4}>
                    <Text size="sm" fw={600} c="bright" lineClamp={1}>
                      {displayName}
                    </Text>
                    <Text size="xs" c="dimmed" lineClamp={1}>
                      {displayUniversity}
                    </Text>
                    <Group gap="xs" mt={2}>
                      <Badge size="xs" color="success">
                        Đã đăng nhập
                      </Badge>
                      <Tooltip label={REPUTATION_TOOLTIP} multiline w={240} withArrow>
                        <Badge
                          size="xs"
                          color="brand"
                          className="app-tabular"
                          rightSection={<IconHelp size={11} />}
                        >
                          {profile.reputationPoints}đ uy tín
                        </Badge>
                      </Tooltip>
                    </Group>
                  </Stack>
                </Menu.Label>

                <Menu.Divider />

                {PROFILE_MENU_ITEMS.map(({ tab, href, label, icon: ItemIcon }) => {
                  const isActiveTab = currentProfileTab === tab;
                  return (
                    <Menu.Item
                      key={tab}
                      component={Link}
                      href={href}
                      leftSection={<ItemIcon size={15} />}
                      c={isActiveTab ? 'brand' : undefined}
                      fw={isActiveTab ? 600 : undefined}
                    >
                      {label}
                    </Menu.Item>
                  );
                })}

                <Menu.Divider />

                <Menu.Item
                  c="danger"
                  leftSection={<IconLogout size={15} />}
                  disabled={isSigningOut}
                  onClick={() => {
                    void handleLogout();
                  }}
                >
                  Đăng xuất
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p={sidebarCollapsed ? 'xs' : 'sm'}>
        <Stack gap="xs" justify="space-between" h="100%">
          <Stack gap={6}>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isRouteActive(pathname, item.href);
              const showUnread =
                !sidebarCollapsed && item.href === '/messages' && unreadMessagesCount > 0;
              return (
                <Tooltip
                  key={item.href}
                  label={item.label}
                  position="right"
                  withArrow
                  disabled={!sidebarCollapsed}
                >
                  <NavLink
                    component={Link}
                    href={item.href}
                    active={active}
                    label={sidebarCollapsed ? undefined : item.label}
                    aria-label={item.label}
                    leftSection={<Icon size={18} />}
                    rightSection={
                      showUnread ? (
                        <Badge size="xs" color="danger" variant="filled" className="app-tabular">
                          {unreadBadgeLabel}
                        </Badge>
                      ) : undefined
                    }
                    mod={{ collapsed: sidebarCollapsed }}
                    classNames={{
                      root: classes.navLinkRoot,
                      section: classes.navLinkSection,
                      body: classes.navLinkBody,
                    }}
                  />
                </Tooltip>
              );
            })}
          </Stack>

          <Tooltip
            label={toggleSidebarLabel}
            position="right"
            withArrow
            disabled={!sidebarCollapsed}
          >
            <NavLink
              component="button"
              type="button"
              label={sidebarCollapsed ? undefined : 'Thu gọn'}
              aria-label={toggleSidebarLabel}
              aria-expanded={!sidebarCollapsed}
              leftSection={
                sidebarCollapsed ? (
                  <IconLayoutSidebarLeftExpand size={18} />
                ) : (
                  <IconLayoutSidebarLeftCollapse size={18} />
                )
              }
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              mod={{ collapsed: sidebarCollapsed }}
              classNames={{
                root: classes.navLinkRoot,
                section: classes.navLinkSection,
                body: classes.navLinkBody,
              }}
            />
          </Tooltip>
        </Stack>
      </AppShell.Navbar>

      <AppShell.Main className="app-main-content">{children}</AppShell.Main>

      <Box
        component="nav"
        aria-label="Điều hướng chính"
        hiddenFrom="sm"
        className={classes.mobileBottomNav}
      >
        <Group h="100%" grow gap={0}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item.href);
            const showMobileUnread = item.href === '/messages' && unreadMessagesCount > 0;
            return (
              <UnstyledButton
                key={item.href}
                component={Link}
                href={item.href}
                h="100%"
                className={classes.mobileNavItem}
                mod={{ active }}
                aria-current={active ? 'page' : undefined}
              >
                <Stack align="center" justify="center" gap={2} h="100%">
                  <Group gap={4} wrap="nowrap">
                    <Icon size={20} />
                    {showMobileUnread ? (
                      <Badge size="xs" color="danger" variant="filled" className="app-tabular">
                        {unreadBadgeLabel}
                      </Badge>
                    ) : null}
                  </Group>
                  <Text size="xs" fw={active ? 700 : 500} c={active ? 'brand' : 'dimmed'}>
                    {item.shortLabel}
                  </Text>
                </Stack>
              </UnstyledButton>
            );
          })}
        </Group>
      </Box>
    </AppShell>
  );
}
