'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { HUST_UNIVERSITY_NAME } from '@/domain/constants';
import {
  busyScheduleSchema,
  signInSchema,
  signUpSchema,
  type SignInInput,
  type SignUpInput,
} from '@/domain/schemas';
import { getOrCreateProfile, requireAuth } from '@/server/dal/auth';
import { getDb } from '@/server/db';
import { profiles, studentBusyBlocks } from '@/server/db/schema';
import { createSupabaseServerClient } from '@/server/supabase/server';
import type { ActionResult, BusyScheduleInput } from './types';
import { mapActionError, sanitizeReturnTo, validationErrorResult } from './validation';

async function resolveSiteOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }

  try {
    const requestHeaders = await headers();
    const originHeader = requestHeaders.get('origin')?.trim();
    if (originHeader) {
      return originHeader.replace(/\/+$/, '');
    }

    const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host');
    if (host) {
      const proto = requestHeaders.get('x-forwarded-proto') ?? 'http';
      return `${proto}://${host}`;
    }
  } catch {
    // Fallback outside request context
  }

  return 'http://localhost:3000';
}

export async function signInAction(
  input: SignInInput & { returnTo?: string }
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return validationErrorResult(parsed.error);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const email = parsed.data.email.toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      const errorMessage = error?.message?.toLowerCase() ?? '';
      if (errorMessage.includes('email not confirmed')) {
        return {
          ok: false,
          error: 'Email chưa được xác nhận. Vui lòng kiểm tra hộp thư email của bạn.',
        };
      }
      return {
        ok: false,
        error: 'Email hoặc mật khẩu không chính xác.',
      };
    }

    const profile = await getOrCreateProfile({
      id: data.user.id,
      email: (data.user.email ?? email).trim().toLowerCase(),
      emailConfirmedAt: data.user.email_confirmed_at ?? null,
      userMetadata: (data.user.user_metadata ?? {}) as Record<string, unknown>,
    });

    const safeReturnTo = sanitizeReturnTo(
      typeof input?.returnTo === 'string' ? input.returnTo : null
    );
    const redirectTo = profile.scheduleSetupCompleted ? safeReturnTo || '/' : '/schedule/setup';

    revalidatePath('/', 'layout');
    return {
      ok: true,
      data: { redirectTo },
    };
  } catch (error) {
    return mapActionError(error, 'Không thể đăng nhập lúc này. Vui lòng thử lại.');
  }
}

export async function signUpAction(
  input: SignUpInput
): Promise<ActionResult<{ requiresEmailConfirmation: boolean; redirectTo?: string }>> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return validationErrorResult(parsed.error);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const email = parsed.data.email.toLowerCase();
    const origin = await resolveSiteOrigin();
    const emailRedirectTo = `${origin}/api/auth/callback`;

    const metadata = {
      fullName: parsed.data.fullName,
      university: HUST_UNIVERSITY_NAME,
      major: parsed.data.major,
      yearLabel: parsed.data.yearLabel,
      phone: parsed.data.phone,
    };

    const { data, error } = await supabase.auth.signUp({
      email,
      password: parsed.data.password,
      options: {
        emailRedirectTo,
        data: metadata,
      },
    });

    if (error) {
      const normalized = error.message.toLowerCase();
      if (normalized.includes('already registered') || normalized.includes('already exists')) {
        return {
          ok: false,
          error: 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc sử dụng email khác.',
        };
      }
      return {
        ok: false,
        error: 'Không thể tạo tài khoản lúc này. Vui lòng kiểm tra thông tin và thử lại.',
      };
    }

    if (!data.user) {
      return {
        ok: false,
        error: 'Không thể tạo tài khoản. Vui lòng thử lại.',
      };
    }

    if (data.session) {
      await getOrCreateProfile({
        id: data.user.id,
        email: (data.user.email ?? email).trim().toLowerCase(),
        emailConfirmedAt: data.user.email_confirmed_at ?? null,
        userMetadata: {
          ...((data.user.user_metadata ?? {}) as Record<string, unknown>),
          ...metadata,
        },
      });

      revalidatePath('/', 'layout');
      return {
        ok: true,
        data: {
          requiresEmailConfirmation: false,
          redirectTo: '/schedule/setup',
        },
      };
    }

    return {
      ok: true,
      data: { requiresEmailConfirmation: true },
      message: 'Vui lòng kiểm tra hộp thư email để xác nhận tài khoản trước khi đăng nhập.',
    };
  } catch (error) {
    return mapActionError(error, 'Không thể đăng ký tài khoản lúc này. Vui lòng thử lại.');
  }
}

export async function signOutAction(): Promise<ActionResult<void>> {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      return {
        ok: false,
        error: 'Không thể đăng xuất lúc này. Vui lòng thử lại.',
      };
    }

    revalidatePath('/', 'layout');
    return {
      ok: true,
      data: undefined,
    };
  } catch (error) {
    return mapActionError(error, 'Không thể đăng xuất lúc này. Vui lòng thử lại.');
  }
}

export async function completeScheduleSetupAction(
  input: BusyScheduleInput
): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const user = await requireAuth({ mode: 'throw' });
    const parsed = busyScheduleSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    await getOrCreateProfile(user);

    const db = getDb();
    await db.transaction(async (tx) => {
      await tx.delete(studentBusyBlocks).where(eq(studentBusyBlocks.profileId, user.id));

      if (parsed.data.length > 0) {
        await tx.insert(studentBusyBlocks).values(
          parsed.data.map((block) => ({
            profileId: user.id,
            weekday: block.weekday,
            startMinute: block.startMinute,
            endMinute: block.endMinute,
          }))
        );
      }

      await tx
        .update(profiles)
        .set({
          scheduleSetupCompleted: true,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, user.id));
    });

    revalidatePath('/', 'layout');
    return {
      ok: true,
      data: { redirectTo: '/' },
    };
  } catch (error) {
    return mapActionError(error, 'Không thể lưu lịch học. Vui lòng thử lại.');
  }
}
