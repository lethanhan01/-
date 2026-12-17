import { type NextRequest, NextResponse } from 'next/server';
import { getOrCreateProfile } from '@/server/dal/auth';
import { createSupabaseServerClient } from '@/server/supabase/server';

function sanitizeNextPath(rawNext: string | null): string | null {
  if (!rawNext) {
    return null;
  }

  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') {
      return null;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const errorRedirectUrl = new URL('/login?error=auth_callback_failed', request.url);
  const code = request.nextUrl.searchParams.get('code');
  const safeNext = sanitizeNextPath(request.nextUrl.searchParams.get('next'));

  if (!code) {
    return NextResponse.redirect(errorRedirectUrl);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.user) {
      return NextResponse.redirect(errorRedirectUrl);
    }

    const user = data.user;
    const profile = await getOrCreateProfile({
      id: user.id,
      email: user.email ?? '',
      emailConfirmedAt: user.email_confirmed_at ?? null,
      userMetadata: (user.user_metadata ?? {}) as Record<string, unknown>,
    });

    const destination = !profile.scheduleSetupCompleted ? '/schedule/setup' : (safeNext ?? '/');
    return NextResponse.redirect(new URL(destination, request.url));
  } catch {
    return NextResponse.redirect(errorRedirectUrl);
  }
}
