import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ScheduleSetupView } from '@/features/onboarding/ScheduleSetupView';
import { getOrCreateProfile, requireAuth } from '@/server/dal/auth';
import { getBusyScheduleByUserId } from '@/server/dal/profile';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Thiết lập lịch rảnh — PartTime Tin Cậy',
};

export default async function ScheduleSetupPage() {
  const user = await requireAuth({ mode: 'redirect' });
  const [profile, initialBusySchedule] = await Promise.all([
    getOrCreateProfile(user),
    getBusyScheduleByUserId(user.id),
  ]);

  if (profile.scheduleSetupCompleted) {
    redirect('/');
  }

  return <ScheduleSetupView profile={profile} initialBusySchedule={initialBusySchedule} />;
}
