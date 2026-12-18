import { ProfileScheduleView, type ProfileTab } from '@/features/profile/ProfileScheduleView';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { getBusyScheduleByUserId, getUserActivityHistory } from '@/server/dal/profile';

interface ProfilePageProps {
  searchParams: Promise<{ tab?: string }>;
}

function resolveInitialTab(rawTab: string | undefined): ProfileTab {
  if (rawTab === 'schedule' || rawTab === 'history') {
    return rawTab;
  }
  return 'profile';
}

export default async function ProfilePage({ searchParams }: Readonly<ProfilePageProps>) {
  const [params, user] = await Promise.all([searchParams, requireAuth({ mode: 'redirect' })]);
  const [{ profile }, initialBusySchedule, { applications, myPosts }] = await Promise.all([
    requireOnboardedUser({ mode: 'redirect' }),
    getBusyScheduleByUserId(user.id),
    getUserActivityHistory(user.id),
  ]);

  return (
    <ProfileScheduleView
      profile={profile}
      initialBusySchedule={initialBusySchedule}
      applications={applications}
      myPosts={myPosts}
      initialTab={resolveInitialTab(params.tab)}
    />
  );
}
