import type { BusyBlockInput } from '@/domain/types';

export type ActionResult<T = void> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export type BusyScheduleInput = BusyBlockInput[];
