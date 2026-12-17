import { Suspense, type ReactNode } from 'react';
import { AppLayout } from '@/components/Layout/AppLayout';
import { requireOnboardedUser } from '@/server/dal/auth';
import { getUnreadMessagesCount } from '@/server/dal/messages';

export const dynamic = 'force-dynamic';

interface AppGroupLayoutProps {
  children: ReactNode;
}

export default async function AppGroupLayout({ children }: Readonly<AppGroupLayoutProps>) {
  const { user, profile } = await requireOnboardedUser({ mode: 'redirect' });
  const unreadTotal = await getUnreadMessagesCount(user.id);

  return (
    <Suspense fallback={null}>
      <AppLayout profile={profile} unreadMessagesCount={unreadTotal}>
        {children}
      </AppLayout>
    </Suspense>
  );
}
