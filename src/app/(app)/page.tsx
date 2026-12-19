import { uuidSchema } from '@/domain/schemas';
import { JobsMapView } from '@/features/jobs/JobsMapView';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { getFilteredJobsForUser } from '@/server/dal/jobs';

interface JobsMapPageProps {
  searchParams: Promise<{ highlightJobId?: string | string[] }>;
}

export default async function JobsMapPage({ searchParams }: Readonly<JobsMapPageProps>) {
  const [resolvedSearchParams, user] = await Promise.all([
    searchParams,
    requireAuth({ mode: 'redirect' }),
  ]);

  const rawHighlightJobId = Array.isArray(resolvedSearchParams.highlightJobId)
    ? resolvedSearchParams.highlightJobId[0]
    : resolvedSearchParams.highlightJobId;
  const parsedHighlight = rawHighlightJobId ? uuidSchema.safeParse(rawHighlightJobId) : null;
  const highlightJobId = parsedHighlight?.success ? parsedHighlight.data : undefined;

  const onboardedPromise = requireOnboardedUser({ mode: 'redirect' });
  const anchorPointPromise = onboardedPromise.then(
    ({ profile }) => profile.anchorPoint ?? null,
    () => null
  );

  const [, { items, anchorPoint, dedupeStats, syncedAt }] = await Promise.all([
    onboardedPromise,
    getFilteredJobsForUser(user.id, {
      radiusKm: 10,
      anchorPointPromise,
    }),
  ]);

  return (
    <JobsMapView
      initialItems={items}
      anchorPoint={anchorPoint}
      dedupeStats={dedupeStats}
      initialSyncedAt={syncedAt}
      highlightJobId={highlightJobId}
    />
  );
}
