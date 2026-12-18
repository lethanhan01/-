import { uuidSchema } from '@/domain/schemas';
import { CommunityFeedView } from '@/features/community/CommunityFeedView';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { getCommunityFeed } from '@/server/dal/community';

interface CommunityPageProps {
  searchParams: Promise<{ compose?: string; companyId?: string; postId?: string }>;
}

function parseOptionalUuid(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  const parsed = uuidSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

export default async function CommunityPage({ searchParams }: Readonly<CommunityPageProps>) {
  const [params, user] = await Promise.all([searchParams, requireAuth({ mode: 'redirect' })]);
  const [{ profile }, feed] = await Promise.all([
    requireOnboardedUser({ mode: 'redirect' }),
    getCommunityFeed(user.id),
  ]);

  return (
    <CommunityFeedView
      profile={profile}
      initialPosts={feed.posts}
      companies={feed.companies}
      anchorZones={feed.anchorZones}
      jobIdByCompanyId={feed.jobIdByCompanyId}
      initialCompose={params.compose}
      initialCompanyId={parseOptionalUuid(params.companyId)}
      initialPostId={parseOptionalUuid(params.postId)}
    />
  );
}
