import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ScheduleSetupView } from '@/features/onboarding/ScheduleSetupView';
import { getOrCreateProfile, requireAuth } from '@/server/dal/auth';
import { getBusyBlocksByUserId } from '@/server/dal/profile';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Thiết lập lịch rảnh — PartTime Tin Cậy',
};

export default async function ScheduleSetupPage() {
  const user = await requireAuth({ mode: 'redirect' });
  const [profile, initialBusyBlocks] = await Promise.all([
    getOrCreateProfile(user),
    getBusyBlocksByUserId(user.id),
  ]);

  if (profile.scheduleSetupCompleted) {
    redirect('/');
  }

  return <ScheduleSetupView profile={profile} initialBusyBlocks={initialBusyBlocks} />;
}
