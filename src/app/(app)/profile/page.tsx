import { ProfileScheduleView, type ProfileTab } from '@/features/profile/ProfileScheduleView';
import { requireOnboardedUser } from '@/server/dal/auth';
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
  const { user, profile } = await requireOnboardedUser({ mode: 'redirect' });
  const [params, initialBusySchedule, { applications, myPosts }] = await Promise.all([
    searchParams,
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
