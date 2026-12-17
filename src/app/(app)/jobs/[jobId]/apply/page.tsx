import { notFound } from 'next/navigation';
import { uuidSchema } from '@/domain/schemas';
import { JobApplyView } from '@/features/jobs/JobApplyView';
import { requireOnboardedUser } from '@/server/dal/auth';
import { getJobDetailById } from '@/server/dal/jobs';

interface JobApplyPageProps {
  params: Promise<{ jobId: string }>;
}

export default async function JobApplyPage({ params }: Readonly<JobApplyPageProps>) {
  const { jobId } = await params;
  const parsedId = uuidSchema.safeParse(jobId);
  if (!parsedId.success) {
    return notFound();
  }

  const { user, profile } = await requireOnboardedUser({ mode: 'redirect' });
  const detail = await getJobDetailById(user.id, parsedId.data);
  if (!detail) {
    return notFound();
  }

  return (
    <JobApplyView
      job={detail.job}
      company={detail.company}
      scheduleMatch={detail.scheduleMatch}
      profile={profile}
      existingApplication={detail.existingApplication}
    />
  );
}
