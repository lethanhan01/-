import dotenv from 'dotenv';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

dotenv.config({ path: '.env.local' });
dotenv.config();

export type CliDatabase = NodePgDatabase<typeof schema>;

export interface CliDbConnection {
  db: CliDatabase;
  pool: Pool;
  close: () => Promise<void>;
}

function sanitizeCliUrl(rawUrl: string): string {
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

function resolveCliSsl(rawUrl: string): false | { rejectUnauthorized: false } {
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
  const rawUrl = resolveCliDatabaseUrl(overrideUrl);
  const pool = new Pool({
    connectionString: sanitizeCliUrl(rawUrl),
    ssl: resolveCliSsl(rawUrl),
    max: 1,
    connectionTimeoutMillis: 10_000,
    query_timeout: 30_000,
  });

  pool.on('error', (err) => {
    console.error('[db:cli] Unexpected idle client error:', err.message);
  });

  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    close: async () => {
      await pool.end();
    },
  };
}
