import 'server-only';

import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import { getServerEnv } from '@/lib/env';
import * as schema from './schema';

export type AppDatabase = PostgresJsDatabase<typeof schema>;

interface CachedDbState {
  sql?: Sql;
  db?: AppDatabase;
}

const globalForDb = globalThis as typeof globalThis & {
  __parttimeJobsDbCache?: CachedDbState;
};

let prodSql: Sql | undefined;
let prodDb: AppDatabase | undefined;

function getCacheTarget(): CachedDbState {
  if (process.env.NODE_ENV !== 'production') {
    globalForDb.__parttimeJobsDbCache ??= {};
    return globalForDb.__parttimeJobsDbCache;
  }
  return { sql: prodSql, db: prodDb };
}

export const POSTGRES_CLIENT_OPTIONS = {
  prepare: false,
  max: 5,
  idle_timeout: 20,
  connect_timeout: 10,
  max_lifetime: 900,
} as const;

export function getSqlClient(): Sql {
  const cache = getCacheTarget();
  if (cache.sql) {
    return cache.sql;
  }

  const { databaseUrl } = getServerEnv();
  const client = postgres(databaseUrl, POSTGRES_CLIENT_OPTIONS);

  if (process.env.NODE_ENV !== 'production') {
    cache.sql = client;
  } else {
    prodSql = client;
  }

  return client;
}

export function getDb(): AppDatabase {
  const cache = getCacheTarget();
  if (cache.db) {
    return cache.db;
  }

  const instance = drizzle(getSqlClient(), { schema });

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
