import 'server-only';

import type { ZodError } from 'zod';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '@/server/dal/errors';
import type { ActionResult } from './types';

export function zodFieldErrors(error: ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = [];
    }
    fieldErrors[key].push(issue.message);
  }

  return fieldErrors;
}

export function validationErrorResult<T = never>(
  error: ZodError,
  fallbackMessage = 'Dữ liệu đầu vào không hợp lệ.'
): ActionResult<T> {
  const fieldErrors = zodFieldErrors(error);
  const firstMessage = error.issues[0]?.message || fallbackMessage;

  return {
    ok: false,
    error: firstMessage,
    fieldErrors,
  };
}

export function mapActionError<T = never>(
  error: unknown,
  fallbackMessage = 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại.'
): ActionResult<T> {
  if (error instanceof UnauthorizedError) {
    return {
      ok: false,
      error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    };
  }

  if (error instanceof ForbiddenError) {
    if (error.message === 'SCHEDULE_SETUP_REQUIRED') {
      return {
        ok: false,
        error: 'Vui lòng hoàn tất thiết lập lịch học trước khi tiếp tục.',
      };
    }
    return {
      ok: false,
      error: error.message || 'Bạn không có quyền thực hiện thao tác này.',
    };
  }

  if (error instanceof NotFoundError) {
    return {
      ok: false,
      error: error.message || 'Không tìm thấy dữ liệu yêu cầu.',
    };
  }

  return {
    ok: false,
    error: fallbackMessage,
  };
}

export function sanitizeReturnTo(rawReturnTo: string | null | undefined): string | null {
  if (!rawReturnTo) {
    return null;
  }

  const trimmed = rawReturnTo.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') {
      return null;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}
