import { uuidSchema } from '@/domain/schemas';
import { MessagesView } from '@/features/messages/MessagesView';
import { formatDateVi } from '@/lib/format';
import { requireOnboardedUser } from '@/server/dal/auth';
import { getCommunityFeed } from '@/server/dal/community';
import { getThreadsForUser } from '@/server/dal/messages';

interface MessagesPageProps {
  searchParams: Promise<{ threadId?: string }>;
}

function parseOptionalUuid(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  const parsed = uuidSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

export default async function MessagesPage({ searchParams }: Readonly<MessagesPageProps>) {
  const { user, profile } = await requireOnboardedUser({ mode: 'redirect' });
  const [params, threadsData, communityData] = await Promise.all([
    searchParams,
    getThreadsForUser(user.id),
    getCommunityFeed(user.id),
  ]);

  const initialTodayDateStr = formatDateVi(new Date());

  return (
    <MessagesView
      profile={profile}
      initialThreads={threadsData.threads}
      companies={communityData.companies}
      posts={communityData.posts}
      contextJobIdByCompanyId={threadsData.contextJobIdByCompanyId}
      initialThreadId={parseOptionalUuid(params.threadId)}
      initialTodayDateStr={initialTodayDateStr}
    />
  );
}
