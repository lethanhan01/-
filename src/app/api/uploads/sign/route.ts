import { type NextRequest, NextResponse } from 'next/server';
import { signUploadRequestSchema } from '@/domain/schemas';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { createSignedUploadTarget } from '@/server/supabase/storage';

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const parsed = signUploadRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid upload request',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  try {
    const signedTarget = await createSignedUploadTarget({
      userId: user.id,
      bucket: parsed.data.bucket,
      mimeType: parsed.data.contentType,
      sizeBytes: parsed.data.sizeBytes,
      fileName: parsed.data.fileName,
    });

    return NextResponse.json(signedTarget, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'Failed to prepare upload URL' }, { status: 500 });
  }
}
