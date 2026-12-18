import type { ReactNode } from 'react';
import { AppLayout } from '@/components/Layout/AppLayout';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { getUnreadMessagesCount } from '@/server/dal/messages';

export const dynamic = 'force-dynamic';

interface AppGroupLayoutProps {
  children: ReactNode;
}

export default async function AppGroupLayout({ children }: Readonly<AppGroupLayoutProps>) {
  const user = await requireAuth({ mode: 'redirect' });
  const [{ profile }, unreadTotal] = await Promise.all([
    requireOnboardedUser({ mode: 'redirect' }),
    getUnreadMessagesCount(user.id),
  ]);

  return (
    <AppLayout profile={profile} unreadMessagesCount={unreadTotal}>
      {children}
    </AppLayout>
  );
}
