import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mockExecute = vi.fn();

vi.mock('@/server/db', () => ({
  getDb: vi.fn(() => ({
    execute: mockExecute,
  })),
}));

import { GET } from './route';

describe('GET /api/health', () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    vi.resetAllMocks();
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it('returns 200 { ok: true, db: "unconfigured" } when DATABASE_URL is unset', async () => {
    delete process.env.DATABASE_URL;

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ ok: true, db: 'unconfigured' });
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('returns 200 { ok: true, db: "connected" } when SELECT 1 succeeds', async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/postgres';
    mockExecute.mockResolvedValue([{ '?column?': 1 }]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ ok: true, db: 'connected' });
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it('recovers with 200 { ok: true, db: "connected" } after a transient 08006 error on retry', async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/postgres';
    mockExecute
      .mockRejectedValueOnce(new Error('Failed query', { cause: { code: '08006' } }))
      .mockResolvedValueOnce([{ '?column?': 1 }]);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true, db: 'connected' });
    expect(mockExecute).toHaveBeenCalledTimes(2);
  });

  it('returns 503 { ok: false, db: "error" } when DB check throws', async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/postgres';
    mockExecute.mockRejectedValue(new Error('connection refused'));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ ok: false, db: 'error' });
  });
});
