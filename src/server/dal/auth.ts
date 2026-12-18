import 'server-only';

import { asc, eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { uuidSchema } from '@/domain/schemas';
import type { StudentProfile } from '@/domain/types';
import { isSupabaseConfigured } from '@/lib/env';
import { getDb } from '@/server/db';
import { withDbRetry } from '@/server/db/retry';
import { anchorZones, profiles, type ProfileRow } from '@/server/db/schema';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { ForbiddenError, UnauthorizedError } from './errors';

export interface SessionAuthUser {
  id: string;
  email: string;
  emailConfirmedAt: string | null;
  userMetadata: Record<string, unknown>;
}

function readMetadataString(
  metadata: Record<string, unknown>,
  keys: readonly string[],
  fallback: string
): string {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return fallback;
}

function mapProfileRow(row: ProfileRow): StudentProfile {
  return {
    id: row.id,
    fullName: row.fullName,
    university: row.university,
    major: row.major,
    yearLabel: row.yearLabel,
    phone: row.phone,
    email: row.email,
    skills: row.skills ?? [],
    bio: row.bio,
    reputationPoints: row.reputationPoints,
    verifiedStudent: row.verifiedStudent,
    anchorZoneId: row.anchorZoneId,
    scheduleSetupCompleted: row.scheduleSetupCompleted,
  };
}

export function isVerifiedStudentEmail(email: string, emailConfirmedAt: string | null): boolean {
  return email.trim().toLowerCase().endsWith('.edu.vn') && Boolean(emailConfirmedAt);
}

export const getSessionUser = cache(async (): Promise<SessionAuthUser | null> => {
  if (!isSupabaseConfigured()) {
    return null;
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (error || !claims || typeof claims.sub !== 'string' || !claims.sub.trim()) {
      return null;
    }

    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
    const userMetadata =
      claims.user_metadata && typeof claims.user_metadata === 'object'
        ? (claims.user_metadata as Record<string, unknown>)
        : {};

    return {
      id: claims.sub.trim(),
      email,
      // Never promote verifiedStudent from user-mutable JWT user_metadata on the claims fast path;
      // authoritative email_confirmed_at is synced via getLiveSessionUser, signInAction, and /api/auth/callback.
      emailConfirmedAt: null,
      userMetadata,
    };
  } catch {
    return null;
  }
});

export const getLiveSessionUser = cache(async (): Promise<SessionAuthUser | null> => {
  if (!isSupabaseConfigured()) {
    return null;
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return null;
    }

    return {
      id: data.user.id,
      email: (data.user.email ?? '').trim().toLowerCase(),
      emailConfirmedAt: data.user.email_confirmed_at ?? null,
      userMetadata: (data.user.user_metadata ?? {}) as Record<string, unknown>,
    };
  } catch {
    return null;
  }
});

export async function getOrCreateProfile(authUser: SessionAuthUser): Promise<StudentProfile> {
  if (!uuidSchema.safeParse(authUser.id).success) {
    throw new UnauthorizedError('Invalid authenticated user identifier');
  }

  const db = getDb();
  const email = authUser.email.trim().toLowerCase();
  const verifiedStudent = isVerifiedStudentEmail(email, authUser.emailConfirmedAt);

  return withDbRetry(async () => {
    const [existing] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, authUser.id))
      .limit(1);

    if (existing) {
      if (!existing.verifiedStudent && verifiedStudent) {
        await db
          .update(profiles)
          .set({ verifiedStudent: true, updatedAt: new Date() })
          .where(eq(profiles.id, authUser.id));
        return mapProfileRow({ ...existing, verifiedStudent: true });
      }
      return mapProfileRow(existing);
    }

    const metadata = authUser.userMetadata ?? {};
    const defaultName = email.includes('@') ? email.split('@')[0] : 'Sinh viên mới';

    const fullName = readMetadataString(metadata, ['full_name', 'fullName', 'name'], defaultName);
    const university = readMetadataString(metadata, ['university'], 'Chưa cập nhật');
    const major = readMetadataString(metadata, ['major'], 'Chưa cập nhật');
    const yearLabel = readMetadataString(metadata, ['year_label', 'yearLabel'], 'Sinh viên');
    const phone = readMetadataString(metadata, ['phone'], '');

    const [defaultZone] = await db
      .select({ id: anchorZones.id })
      .from(anchorZones)
      .orderBy(asc(anchorZones.label))
      .limit(1);

    await db
      .insert(profiles)
      .values({
        id: authUser.id,
        fullName,
        university,
        major,
        yearLabel,
        phone,
        email,
        verifiedStudent,
        anchorZoneId: defaultZone?.id ?? null,
        scheduleSetupCompleted: false,
      })
      .onConflictDoNothing();

    const [created] = await db.select().from(profiles).where(eq(profiles.id, authUser.id)).limit(1);
    if (!created) {
      throw new Error(`Unable to load or create profile for user ${authUser.id}`);
    }

    return mapProfileRow(created);
  });
}

export const getCurrentProfile = cache(
  async (): Promise<{ user: SessionAuthUser; profile: StudentProfile } | null> => {
    const user = await getSessionUser();
    if (!user) {
      return null;
    }

    const profile = await getOrCreateProfile(user);
    return { user, profile };
  }
);

export type AuthVerificationMode = 'claims' | 'live';

export interface RequireAuthOptions {
  mode?: 'redirect' | 'throw';
  verification?: AuthVerificationMode;
}

export async function requireAuth(opts?: RequireAuthOptions): Promise<SessionAuthUser> {
  const mode = opts?.mode ?? 'redirect';
  const verification = opts?.verification ?? (mode === 'throw' ? 'live' : 'claims');
  const user = verification === 'live' ? await getLiveSessionUser() : await getSessionUser();

  if (!user) {
    if (mode === 'throw') {
      throw new UnauthorizedError();
    }
    redirect('/login');
  }

  return user;
}

export async function requireOnboardedUser(
  opts?: RequireAuthOptions
): Promise<{ user: SessionAuthUser; profile: StudentProfile }> {
  const mode = opts?.mode ?? 'redirect';
  const verification = opts?.verification ?? (mode === 'throw' ? 'live' : 'claims');

  let current: { user: SessionAuthUser; profile: StudentProfile } | null;
  if (verification === 'live') {
    const liveUser = await getLiveSessionUser();
    current = liveUser ? { user: liveUser, profile: await getOrCreateProfile(liveUser) } : null;
  } else {
    current = await getCurrentProfile();
  }

  if (!current) {
    if (mode === 'throw') {
      throw new UnauthorizedError();
    }
    redirect('/login');
  }

  if (!current.profile.scheduleSetupCompleted) {
    if (mode === 'throw') {
      throw new ForbiddenError('SCHEDULE_SETUP_REQUIRED');
    }
    redirect('/schedule/setup');
  }

  return current;
}
