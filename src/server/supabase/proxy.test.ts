import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

interface MockServerClientOptions {
  cookies: {
    getAll: () => Array<{ name: string; value: string }>;
    setAll: (
      cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>,
      headers?: Record<string, string>
    ) => void;
  };
}

const { mockGetClaims, mockCreateServerClient } = vi.hoisted(() => {
  const getClaims = vi.fn();
  const createServerClient = vi.fn<
    (
      url: string,
      key: string,
      options: MockServerClientOptions
    ) => { auth: { getClaims: typeof getClaims } }
  >(() => ({
    auth: {
      getClaims,
    },
  }));
  return { mockGetClaims: getClaims, mockCreateServerClient: createServerClient };
});

vi.mock('@supabase/ssr', () => ({
  createServerClient: mockCreateServerClient,
}));

import { updateSession } from './proxy';

describe('src/server/supabase/proxy (updateSession)', () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalPublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key';
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  afterEach(() => {
    if (originalUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    }

    if (originalPublishableKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPublishableKey;
    }

    if (originalAnonKey === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
    }
  });

  it('redirects unauthenticated page requests to /login?returnTo=<encodedPath>', async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    const request = new NextRequest('http://localhost:3000/community');
    const response = await updateSession(request);

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/login?returnTo=%2Fcommunity'
    );
  });

  it('returns 401 JSON for unauthenticated /api/* requests instead of HTML redirect', async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    const request = new NextRequest('http://localhost:3000/api/jobs');
    const response = await updateSession(request);

    expect(response.status).toBe(401);
    expect(response.headers.get('location')).toBeNull();
    await expect(response.json()).resolves.toEqual({ error: 'Unauthorized' });
  });

  it('bypasses Supabase auth completely for /api/health while still running updateSession on /login', async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    const healthResponse = await updateSession(new NextRequest('http://localhost:3000/api/health'));
    expect(healthResponse.status).toBe(200);
    expect(healthResponse.headers.get('location')).toBeNull();
    expect(mockCreateServerClient).not.toHaveBeenCalled();
    expect(mockGetClaims).not.toHaveBeenCalled();

    const loginResponse = await updateSession(new NextRequest('http://localhost:3000/login'));
    expect(loginResponse.status).toBe(200);
    expect(loginResponse.headers.get('location')).toBeNull();
    expect(mockCreateServerClient).toHaveBeenCalledTimes(1);
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
  });

  it('passes through protected routes when getClaims returns authenticated claims', async () => {
    mockGetClaims.mockResolvedValue({
      data: {
        claims: {
          sub: '11111111-1111-4111-8111-111111111111',
          email: 'student@hust.edu.vn',
        },
      },
      error: null,
    });

    const response = await updateSession(new NextRequest('http://localhost:3000/community'));

    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
  });

  it('bypasses gracefully when Supabase env vars are not configured', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    const response = await updateSession(new NextRequest('http://localhost:3000/community'));

    expect(response.status).toBe(200);
    expect(mockCreateServerClient).not.toHaveBeenCalled();
  });

  it('copies cookies written via setAll onto redirect responses', async () => {
    mockCreateServerClient.mockImplementationOnce((_url, _key, options) => ({
      auth: {
        getClaims: vi.fn(async () => {
          options.cookies.setAll(
            [{ name: 'sb-cleared', value: '', options: { path: '/', maxAge: 0 } }],
            { 'Cache-Control': 'private, no-store' }
          );
          return { data: null, error: null };
        }),
      },
    }));

    const response = await updateSession(new NextRequest('http://localhost:3000/jobs?q=barista'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/login?returnTo=%2Fjobs%3Fq%3Dbarista'
    );
    expect(response.cookies.get('sb-cleared')).toBeDefined();
  });
});
