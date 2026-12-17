import { uuidSchema } from '@/domain/schemas';
import { JobsMapView } from '@/features/jobs/JobsMapView';
import { requireOnboardedUser } from '@/server/dal/auth';
import { getFilteredJobsForUser } from '@/server/dal/jobs';

interface JobsMapPageProps {
  searchParams: Promise<{ highlightJobId?: string | string[] }>;
}

export default async function JobsMapPage({ searchParams }: Readonly<JobsMapPageProps>) {
  const resolvedSearchParams = await searchParams;
  const rawHighlightJobId = Array.isArray(resolvedSearchParams.highlightJobId)
    ? resolvedSearchParams.highlightJobId[0]
    : resolvedSearchParams.highlightJobId;
  const parsedHighlight = rawHighlightJobId ? uuidSchema.safeParse(rawHighlightJobId) : null;
  const highlightJobId = parsedHighlight?.success ? parsedHighlight.data : undefined;

  const { user, profile } = await requireOnboardedUser({ mode: 'redirect' });
  const { items, anchorZone, dedupeStats, syncedAt } = await getFilteredJobsForUser(user.id, {
    radiusKm: 10,
    ...(profile.anchorZoneId ? { zoneId: profile.anchorZoneId } : {}),
  });

  return (
    <JobsMapView
      initialItems={items}
      anchorZone={anchorZone}
      dedupeStats={dedupeStats}
      initialSyncedAt={syncedAt}
      highlightJobId={highlightJobId}
    />
  );
}
