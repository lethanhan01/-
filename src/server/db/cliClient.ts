import dotenv from 'dotenv';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import * as schema from './schema';

dotenv.config({ path: '.env.local' });
dotenv.config();

export type CliDatabase = PostgresJsDatabase<typeof schema>;

export interface CliDbConnection {
  db: CliDatabase;
  sql: Sql;
  close: () => Promise<void>;
}

export function resolveCliDatabaseUrl(overrideUrl?: string): string {
  const url = (overrideUrl ?? process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '').trim();
  if (!url) {
    throw new Error('DIRECT_URL or DATABASE_URL is required to run CLI database scripts.');
  }
  if (!url.startsWith('postgres://') && !url.startsWith('postgresql://')) {
    throw new Error('DIRECT_URL / DATABASE_URL must be a valid PostgreSQL connection string.');
  }
  return url;
}

export function createCliDb(overrideUrl?: string): CliDbConnection {
  const url = resolveCliDatabaseUrl(overrideUrl);
  const sql = postgres(url, { prepare: false, max: 1 });
  const db = drizzle(sql, { schema });

  return {
    db,
    sql,
    close: async () => {
      await sql.end({ timeout: 5 });
    },
  };
}
