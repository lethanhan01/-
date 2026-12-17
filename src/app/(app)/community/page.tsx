import { uuidSchema } from '@/domain/schemas';
import { CommunityFeedView } from '@/features/community/CommunityFeedView';
import { requireOnboardedUser } from '@/server/dal/auth';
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
  const { user, profile } = await requireOnboardedUser({ mode: 'redirect' });
  const [params, feed] = await Promise.all([searchParams, getCommunityFeed(user.id)]);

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
