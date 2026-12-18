import 'server-only';

const TRANSIENT_ERROR_CODES = new Set([
  // PostgreSQL transient / timeout / connection SQLSTATE codes
  '57014', // query_canceled / statement timeout
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '08000', // connection_exception
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  // Node.js / pg socket error codes
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ECONNREFUSED',
]);

const TRANSIENT_MESSAGE_RE =
  /canceling statement due to statement timeout|connection terminated unexpectedly|client has encountered a connection error|timeout expired|connect_timeout|query read timeout/i;

const MAX_CAUSE_DEPTH = 3;

export interface DbRetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
}

function isNonTransientControlError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const record = error as Record<string, unknown>;
  if (
    typeof record.digest === 'string' &&
    (record.digest.startsWith('NEXT_REDIRECT') || record.digest.startsWith('NEXT_NOT_FOUND'))
  ) {
    return true;
  }

  const name = typeof record.name === 'string' ? record.name : '';
  return name === 'UnauthorizedError' || name === 'ForbiddenError' || name === 'NotFoundError';
}

export function isTransientDbError(error: unknown): boolean {
  let current: unknown = error;

  for (
    let depth = 0;
    depth <= MAX_CAUSE_DEPTH && current !== null && current !== undefined;
    depth += 1
  ) {
    if (isNonTransientControlError(current)) {
      return false;
    }

    if (typeof current === 'object') {
      const record = current as Record<string, unknown>;
      if (typeof record.code === 'string' && TRANSIENT_ERROR_CODES.has(record.code)) {
        return true;
      }
      if (typeof record.message === 'string' && TRANSIENT_MESSAGE_RE.test(record.message)) {
        return true;
      }
      current = record.cause;
    } else if (typeof current === 'string') {
      return TRANSIENT_MESSAGE_RE.test(current);
    } else {
      break;
    }
  }

  return false;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function withDbRetry<T>(
  operation: () => Promise<T>,
  options?: DbRetryOptions
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 1;
  const baseDelayMs = options?.baseDelayMs ?? 150;

  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= maxRetries || !isTransientDbError(error)) {
        throw error;
      }
      attempt += 1;
      await sleep(baseDelayMs * attempt);
    }
  }
}
