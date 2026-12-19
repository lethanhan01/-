import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { ForbiddenError, NotFoundError, UnauthorizedError } from '@/server/dal/errors';
import { isTransientDbError, withDbRetry } from './retry';

describe('server/db/retry', () => {
  it('classifies transient postgres connection and socket errors including Drizzle-wrapped causes', () => {
    expect(isTransientDbError(new Error('Failed query', { cause: { code: '08006' } }))).toBe(true);
    expect(isTransientDbError({ code: '57P01', message: 'terminating connection' })).toBe(true);
    expect(isTransientDbError({ code: 'ECONNRESET', message: 'read ECONNRESET' })).toBe(true);
    expect(isTransientDbError(new Error('Connection terminated unexpectedly'))).toBe(true);
  });

  it('does NOT classify statement timeouts (57014), constraint, syntax, domain, or redirect errors as transient', () => {
    expect(
      isTransientDbError({ code: '57014', message: 'canceling statement due to statement timeout' })
    ).toBe(false);
    expect(
      isTransientDbError(
        new Error('Failed query', { cause: { code: '57014', message: 'statement timeout' } })
      )
    ).toBe(false);
    expect(isTransientDbError(new Error('Query read timeout'))).toBe(false);
    expect(isTransientDbError({ code: '23505', message: 'duplicate key value' })).toBe(false);
    expect(isTransientDbError({ code: '23503', message: 'foreign key violation' })).toBe(false);
    expect(isTransientDbError(new Error('Failed query', { cause: { code: '22P02' } }))).toBe(false);
    expect(isTransientDbError(new UnauthorizedError())).toBe(false);
    expect(isTransientDbError(new ForbiddenError('SCHEDULE_SETUP_REQUIRED'))).toBe(false);
    expect(isTransientDbError(new NotFoundError())).toBe(false);
    expect(
      isTransientDbError(
        Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/login;307;' })
      )
    ).toBe(false);
  });

  it('retries once on transient error and resolves when second attempt succeeds', async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('Failed query', { cause: { code: '08006' } }))
      .mockResolvedValueOnce('ok');

    await expect(withDbRetry(operation, { maxRetries: 1, baseDelayMs: 0 })).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('rethrows immediately without retrying on non-transient errors', async () => {
    const constraintErr = new Error('Failed query', { cause: { code: '23505' } });
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(constraintErr);

    await expect(withDbRetry(operation, { maxRetries: 2, baseDelayMs: 0 })).rejects.toBe(
      constraintErr
    );
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('stops after maxRetries and rethrows the last transient error', async () => {
    const connErr = new Error('Failed query', { cause: { code: '08006' } });
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(connErr);

    await expect(withDbRetry(operation, { maxRetries: 1, baseDelayMs: 0 })).rejects.toBe(connErr);
    expect(operation).toHaveBeenCalledTimes(2);
  });
});
