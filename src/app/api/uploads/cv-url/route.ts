import { eq } from 'drizzle-orm';
import { type NextRequest, NextResponse } from 'next/server';
import { uuidSchema } from '@/domain/schemas';
import { getDb } from '@/server/db';
import { applications } from '@/server/db/schema';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { assertOwnedStoragePath, createSignedCvDownloadUrl } from '@/server/supabase/storage';

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rawApplicationId = request.nextUrl.searchParams.get('applicationId');
  const parsedApplicationId = uuidSchema.safeParse(rawApplicationId);
  if (!parsedApplicationId.success) {
    return NextResponse.json({ error: 'Invalid applicationId' }, { status: 400 });
  }

  try {
    const db = getDb();
    const [application] = await db
      .select({
        id: applications.id,
        applicantId: applications.applicantId,
        attachmentPath: applications.attachmentPath,
        attachmentName: applications.attachmentName,
      })
      .from(applications)
      .where(eq(applications.id, parsedApplicationId.data))
      .limit(1);

    if (!application) {
      return NextResponse.json({ error: 'Application not found' }, { status: 404 });
    }

    if (application.applicantId !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!application.attachmentPath) {
      return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
    }

    try {
      assertOwnedStoragePath(user.id, application.attachmentPath);
    } catch {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const signedUrl = await createSignedCvDownloadUrl(application.attachmentPath, 60);

    return NextResponse.json(
      {
        signedUrl,
        fileName: application.attachmentName,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json({ error: 'Failed to generate CV download URL' }, { status: 500 });
  }
}
