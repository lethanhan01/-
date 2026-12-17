import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mockPostgres = vi.fn<(url: string, opts?: unknown) => { __mockSql: boolean }>(() => ({
  __mockSql: true,
}));
vi.mock('postgres', () => ({
  default: (url: string, opts?: unknown) => mockPostgres(url, opts),
}));

const mockDrizzle = vi.fn((client: unknown, opts: unknown) => ({ __mockDb: true, client, opts }));
vi.mock('drizzle-orm/postgres-js', () => ({
  drizzle: (client: unknown, opts: unknown) => mockDrizzle(client, opts),
}));

const mockGetServerEnv = vi.fn(() => ({
  databaseUrl: 'postgresql://postgres:secret@pooler.example.com:6543/postgres?pgbouncer=true',
}));
vi.mock('@/lib/env', () => ({
  getServerEnv: () => mockGetServerEnv(),
}));

import { getDb, getSqlClient } from './index';

describe('server/db pool configuration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete (globalThis as typeof globalThis & { __parttimeJobsDbCache?: unknown })
      .__parttimeJobsDbCache;
  });

  it('configures postgres.js with Supabase Transaction Pooler safe timeouts and caches client', () => {
    const first = getSqlClient();
    const second = getSqlClient();

    expect(first).toBe(second);
    expect(mockPostgres).toHaveBeenCalledTimes(1);
    expect(mockPostgres).toHaveBeenCalledWith(
      'postgresql://postgres:secret@pooler.example.com:6543/postgres?pgbouncer=true',
      expect.objectContaining({
        prepare: false,
        max: 5,
        idle_timeout: 20,
        connect_timeout: 10,
        max_lifetime: 900,
      })
    );

    const dbFirst = getDb();
    const dbSecond = getDb();
    expect(dbFirst).toBe(dbSecond);
    expect(mockDrizzle).toHaveBeenCalledTimes(1);
  });
});
