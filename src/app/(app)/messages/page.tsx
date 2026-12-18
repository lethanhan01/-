import { uuidSchema } from '@/domain/schemas';
import { MessagesView } from '@/features/messages/MessagesView';
import { formatDateVi } from '@/lib/format';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { getMessagesPageData } from '@/server/dal/messages';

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
  const [params, user] = await Promise.all([searchParams, requireAuth({ mode: 'redirect' })]);
  const [{ profile }, data] = await Promise.all([
    requireOnboardedUser({ mode: 'redirect' }),
    getMessagesPageData(user.id),
  ]);

  const initialTodayDateStr = formatDateVi(new Date());

  return (
    <MessagesView
      profile={profile}
      initialThreads={data.threads}
      companies={data.companies}
      posts={data.posts}
      contextJobIdByCompanyId={data.contextJobIdByCompanyId}
      initialThreadId={parseOptionalUuid(params.threadId)}
      initialTodayDateStr={initialTodayDateStr}
    />
  );
}
