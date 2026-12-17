import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentProfile } from '@/server/dal/auth';

export const dynamic = 'force-dynamic';

interface AuthLayoutProps {
  children: ReactNode;
}

export default async function AuthLayout({ children }: AuthLayoutProps) {
  const current = await getCurrentProfile();

  if (current) {
    if (!current.profile.scheduleSetupCompleted) {
      redirect('/schedule/setup');
    }
    redirect('/');
  }

  return children;
}
