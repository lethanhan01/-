import { notFound } from 'next/navigation';
import { uuidSchema } from '@/domain/schemas';
import { JobDetailView } from '@/features/jobs/JobDetailView';
import { requireAuth, requireOnboardedUser } from '@/server/dal/auth';
import { getJobDetailById } from '@/server/dal/jobs';

interface JobDetailPageProps {
  params: Promise<{ jobId: string }>;
}

export default async function JobDetailPage({ params }: Readonly<JobDetailPageProps>) {
  const { jobId } = await params;
  const parsedId = uuidSchema.safeParse(jobId);
  if (!parsedId.success) {
    return notFound();
  }

  const user = await requireAuth({ mode: 'redirect' });
  const [, detail] = await Promise.all([
    requireOnboardedUser({ mode: 'redirect' }),
    getJobDetailById(user.id, parsedId.data),
  ]);
  if (!detail) {
    return notFound();
  }

  return (
    <JobDetailView
      job={detail.job}
      company={detail.company}
      scheduleMatch={detail.scheduleMatch}
      companyPosts={detail.companyPosts}
      existingApplication={detail.existingApplication}
      allCompanies={detail.allCompanies}
      anchorZones={detail.anchorZones}
    />
  );
}
