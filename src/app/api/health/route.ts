import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/server/db';
import { withDbRetry } from '@/server/db/retry';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function GET() {
  if (!process.env.DATABASE_URL?.trim()) {
    return NextResponse.json(
      { ok: true, db: 'unconfigured' },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const db = getDb();
    await withDbRetry(() => db.execute(sql`SELECT 1`));
    return NextResponse.json(
      { ok: true, db: 'connected' },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, db: 'error' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
