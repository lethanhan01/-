import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/server/db';

export async function GET() {
  if (!process.env.DATABASE_URL?.trim()) {
    return NextResponse.json({ ok: true, db: 'unconfigured' }, { status: 200 });
  }

  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);
    return NextResponse.json({ ok: true, db: 'connected' }, { status: 200 });
  } catch {
    return NextResponse.json({ ok: false, db: 'error' }, { status: 503 });
  }
}
