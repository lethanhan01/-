import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockPoolOn, mockPoolInstances, MockPool, mockDrizzle, mockGetServerEnv } = vi.hoisted(
  () => {
    const poolOn = vi.fn();
    const instances: Array<{ options: unknown; on: typeof poolOn }> = [];
    const PoolCtor = vi.fn(function (this: Record<string, unknown>, options: unknown) {
      this.options = options;
      this.on = poolOn;
      instances.push(this as unknown as { options: unknown; on: typeof poolOn });
    });
    const drizzleFn = vi.fn((pool: unknown, opts: unknown) => ({ __mockDb: true, pool, opts }));
    const getEnvFn = vi.fn(() => ({
      databaseUrl:
        'postgresql://postgres.ref:sec%40ret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&application_name=web',
    }));
    return {
      mockPoolOn: poolOn,
      mockPoolInstances: instances,
      MockPool: PoolCtor,
      mockDrizzle: drizzleFn,
      mockGetServerEnv: getEnvFn,
    };
  }
);

vi.mock('pg', () => ({
  Pool: MockPool,
}));

vi.mock('drizzle-orm/node-postgres', () => ({
  drizzle: (pool: unknown, opts: unknown) => mockDrizzle(pool, opts),
}));

vi.mock('@/lib/env', () => ({
  getServerEnv: () => mockGetServerEnv(),
}));

import { getDb, getPgPoolOptions, getPool, resolvePgSslConfig, sanitizeDatabaseUrl } from './index';

describe('server/db pg.Pool configuration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPoolInstances.length = 0;
    delete (globalThis as typeof globalThis & { __parttimeJobsDbCache?: unknown })
      .__parttimeJobsDbCache;
  });

  it('strips Prisma pgbouncer and sslmode/ssl params while preserving credentials and other query params', () => {
    expect(
      sanitizeDatabaseUrl(
        'postgresql://postgres.ref:sec%40ret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require&ssl=true&application_name=web'
      )
    ).toBe(
      'postgresql://postgres.ref:sec%40ret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?application_name=web'
    );
    expect(sanitizeDatabaseUrl('not-a-url')).toBe('not-a-url');
  });

  it('enables TLS for remote hosts and disables SSL for localhost or sslmode=disable', () => {
    expect(
      resolvePgSslConfig(
        'postgresql://postgres.ref:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres'
      )
    ).toEqual({ rejectUnauthorized: false });
    expect(resolvePgSslConfig('postgresql://postgres:pass@localhost:5432/postgres')).toBe(false);
    expect(resolvePgSslConfig('postgresql://postgres:pass@127.0.0.1:5432/postgres')).toBe(false);
    expect(resolvePgSslConfig('postgresql://postgres:pass@[::1]:5432/postgres')).toBe(false);
    expect(
      resolvePgSslConfig(
        'postgresql://postgres.ref:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=disable'
      )
    ).toBe(false);
  });

  it('returns distinct idle, exit, and Vercel-aware max pool options for production vs development', () => {
    expect(getPgPoolOptions('production', {} as unknown as NodeJS.ProcessEnv)).toEqual({
      max: 10,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      query_timeout: 15_000,
      allowExitOnIdle: true,
    });
    expect(getPgPoolOptions('production', { VERCEL: '1' } as unknown as NodeJS.ProcessEnv)).toEqual(
      {
        max: 3,
        idleTimeoutMillis: 20_000,
        connectionTimeoutMillis: 10_000,
        query_timeout: 15_000,
        allowExitOnIdle: true,
      }
    );
    expect(
      getPgPoolOptions('production', {
        VERCEL: '1',
        DB_POOL_MAX: '6',
      } as unknown as NodeJS.ProcessEnv)
    ).toEqual({
      max: 6,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      query_timeout: 15_000,
      allowExitOnIdle: true,
    });
    expect(
      getPgPoolOptions('development', { DB_POOL_MAX: 'invalid' } as unknown as NodeJS.ProcessEnv)
    ).toEqual({
      max: 10,
      idleTimeoutMillis: 60_000,
      connectionTimeoutMillis: 10_000,
      query_timeout: 15_000,
      allowExitOnIdle: false,
    });
  });

  it('creates singleton pg.Pool with sanitized URL, SSL, error listener, and caches Drizzle instance', () => {
    const first = getPool();
    const second = getPool();

    expect(first).toBe(second);
    expect(MockPool).toHaveBeenCalledTimes(1);
    expect(MockPool).toHaveBeenCalledWith(
      expect.objectContaining({
        connectionString:
          'postgresql://postgres.ref:sec%40ret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?application_name=web',
        ssl: { rejectUnauthorized: false },
        max: 10,
        connectionTimeoutMillis: 10_000,
        query_timeout: 15_000,
      })
    );
    expect(mockPoolOn).toHaveBeenCalledWith('error', expect.any(Function));

    const dbFirst = getDb();
    const dbSecond = getDb();
    expect(dbFirst).toBe(dbSecond);
    expect(mockDrizzle).toHaveBeenCalledTimes(1);
  });
});
