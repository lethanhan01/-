import 'server-only';

import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { getServerEnv } from '@/lib/env';
import * as schema from './schema';

export type AppDatabase = NodePgDatabase<typeof schema>;

export interface PgPoolOptions {
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  query_timeout: number;
  allowExitOnIdle: boolean;
}

interface CachedDbState {
  pool?: Pool;
  db?: AppDatabase;
}

const globalForDb = globalThis as typeof globalThis & {
  __parttimeJobsDbCache?: CachedDbState;
};

let prodPool: Pool | undefined;
let prodDb: AppDatabase | undefined;

function getCacheTarget(): CachedDbState {
  if (process.env.NODE_ENV !== 'production') {
    globalForDb.__parttimeJobsDbCache ??= {};
    return globalForDb.__parttimeJobsDbCache;
  }
  return { pool: prodPool, db: prodDb };
}

export function sanitizeDatabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete('pgbouncer');
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('ssl');
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function resolvePgSslConfig(rawUrl: string): false | { rejectUnauthorized: false } {
  try {
    const parsed = new URL(rawUrl);
    const hostname = parsed.hostname.toLowerCase();
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    const sslParam = parsed.searchParams.get('ssl')?.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]' ||
      sslMode === 'disable' ||
      sslParam === 'false' ||
      sslParam === '0'
    ) {
      return false;
    }
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

export function getPgPoolOptions(
  nodeEnv: string = process.env.NODE_ENV ?? 'development'
): PgPoolOptions {
  const isProd = nodeEnv === 'production';
  return {
    max: 10,
    idleTimeoutMillis: isProd ? 20_000 : 60_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
    allowExitOnIdle: isProd,
  };
}

export function getPool(): Pool {
  const cache = getCacheTarget();
  if (cache.pool) {
    return cache.pool;
  }

  const { databaseUrl } = getServerEnv();
  const connectionString = sanitizeDatabaseUrl(databaseUrl);
  const ssl = resolvePgSslConfig(databaseUrl);
  const pool = new Pool({
    connectionString,
    ssl,
    ...getPgPoolOptions(),
  });

  pool.on('error', (err) => {
    console.error('[db] Unexpected idle client error:', err.message);
  });

  if (process.env.NODE_ENV !== 'production') {
    cache.pool = pool;
  } else {
    prodPool = pool;
  }

  return pool;
}

export function getDb(): AppDatabase {
  const cache = getCacheTarget();
  if (cache.db) {
    return cache.db;
  }

  const instance = drizzle(getPool(), { schema });

  if (process.env.NODE_ENV !== 'production') {
    cache.db = instance;
  } else {
    prodDb = instance;
  }

  return instance;
}

export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

export { schema };
