import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getPublicEnv, getServerEnv, isSupabaseConfigured } from './env';
import { formatDateTimeVi, formatDateVi, formatTimeVi } from './format';

describe('format (Asia/Ho_Chi_Minh deterministic Vietnamese formatting)', () => {
  it('formats UTC timestamp into Asia/Ho_Chi_Minh date dd/MM/yyyy', () => {
    expect(formatDateVi('2026-01-01T18:30:00.000Z')).toBe('02/01/2026');
    expect(formatDateVi(new Date('2026-01-01T18:30:00.000Z'))).toBe('02/01/2026');
  });

  it('formats UTC timestamp into Asia/Ho_Chi_Minh time HH:mm', () => {
    expect(formatTimeVi('2026-01-01T18:30:00.000Z')).toBe('01:30');
    expect(formatTimeVi(new Date('2026-01-01T18:30:00.000Z'))).toBe('01:30');
  });

  it('formats UTC timestamp into Asia/Ho_Chi_Minh date and time', () => {
    const formatted = formatDateTimeVi('2026-01-01T18:30:00.000Z');
    expect(formatted).toContain('01:30');
    expect(formatted).toContain('02/01/2026');
  });
});

describe('env (lazy Zod validation)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_OPENMAPVN_API_KEY;
    delete process.env.DATABASE_URL;
    delete process.env.DIRECT_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('returns false from isSupabaseConfigured when env vars are unset or incomplete', () => {
    expect(isSupabaseConfigured()).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    expect(isSupabaseConfigured()).toBe(false);
  });

  it('returns true from isSupabaseConfigured when URL and publishable or anon key are set', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key';
    expect(isSupabaseConfigured()).toBe(true);

    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'eyJ_legacy_anon_key';
    expect(isSupabaseConfigured()).toBe(true);
  });

  it('getPublicEnv supports NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and falls back to NEXT_PUBLIC_SUPABASE_ANON_KEY', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_123';
    process.env.NEXT_PUBLIC_OPENMAPVN_API_KEY = 'openmap_key_456';

    expect(getPublicEnv()).toEqual({
      supabaseUrl: 'https://example.supabase.co',
      supabasePublishableKey: 'sb_publishable_123',
      openMapVnApiKey: 'openmap_key_456',
    });

    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'legacy_anon_789';

    expect(getPublicEnv()).toEqual({
      supabaseUrl: 'https://example.supabase.co',
      supabasePublishableKey: 'legacy_anon_789',
      openMapVnApiKey: 'openmap_key_456',
    });
  });

  it('getPublicEnv throws descriptive error when URL or key is missing', () => {
    expect(() => getPublicEnv()).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL|NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/i
    );

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    expect(() => getPublicEnv()).toThrow(
      /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY|NEXT_PUBLIC_SUPABASE_ANON_KEY/i
    );
  });

  it('getServerEnv validates DATABASE_URL lazily', () => {
    expect(() => getServerEnv()).toThrow(/DATABASE_URL/i);

    process.env.DATABASE_URL = 'postgresql://postgres:secret@localhost:5432/postgres';
    process.env.DIRECT_URL = 'postgresql://postgres:secret@localhost:5432/postgres';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_role_secret';

    expect(getServerEnv()).toEqual({
      databaseUrl: 'postgresql://postgres:secret@localhost:5432/postgres',
      directUrl: 'postgresql://postgres:secret@localhost:5432/postgres',
      supabaseServiceRoleKey: 'service_role_secret',
    });
  });
});
