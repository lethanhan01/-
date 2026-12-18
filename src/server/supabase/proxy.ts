import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import { getPublicEnv, isSupabaseConfigured } from '@/lib/env';

const PUBLIC_PATH_PREFIXES = [
  '/login',
  '/register',
  '/auth',
  '/api/auth/callback',
  '/api/health',
] as const;

function isPublicPathname(pathname: string): boolean {
  return PUBLIC_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isApiPathname(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function copyCookies(source: NextResponse, target: NextResponse): void {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
}

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  if (!isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  if (request.nextUrl.pathname === '/api/health') {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });
  const { supabaseUrl, supabasePublishableKey } = getPublicEnv();

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        if (headers) {
          Object.entries(headers).forEach(([key, value]) => {
            supabaseResponse.headers.set(key, value);
          });
        }
      },
    },
  });

  // IMPORTANT: Do not run any code between createServerClient and supabase.auth.getClaims().
  const { data } = await supabase.auth.getClaims();
  const userClaims = data?.claims;

  const { pathname, search } = request.nextUrl;

  if (!userClaims && !isPublicPathname(pathname)) {
    if (isApiPathname(pathname)) {
      const unauthorizedResponse = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      copyCookies(supabaseResponse, unauthorizedResponse);
      return unauthorizedResponse;
    }

    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.search = '';
    redirectUrl.searchParams.set('returnTo', `${pathname}${search}`);

    const redirectResponse = NextResponse.redirect(redirectUrl);
    copyCookies(supabaseResponse, redirectResponse);
    return redirectResponse;
  }

  return supabaseResponse;
}
