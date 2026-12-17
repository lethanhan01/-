'use server';

import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { openThreadSchema, sendMessageSchema, uuidSchema } from '@/domain/schemas';
import type { ChatMessage, ProfileCardSnapshot } from '@/domain/types';
import { requireOnboardedUser } from '@/server/dal/auth';
import { ForbiddenError, NotFoundError } from '@/server/dal/errors';
import { canonicalizeParticipantPair } from '@/server/dal/messages';
import { getDb } from '@/server/db';
import { chatMessages, chatThreadReads, chatThreads, profiles } from '@/server/db/schema';
import type { ActionResult } from './types';
import { mapActionError, validationErrorResult } from './validation';

const sendMessageWithThreadSchema = z.object({ threadId: uuidSchema }).and(sendMessageSchema);

function isUniqueViolationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { code?: unknown; cause?: { code?: unknown } };
  return err.code === '23505' || err.cause?.code === '23505';
}

export async function openOrCreateThreadAction(
  input: unknown
): Promise<ActionResult<{ threadId: string }>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw' });
    const parsed = openThreadSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const { participantAId, participantBId } = canonicalizeParticipantPair(
      user.id,
      parsed.data.peerId
    );
    const contextPostId = parsed.data.contextPostId ?? null;
    const contextCompanyId = parsed.data.contextCompanyId ?? null;

    const db = getDb();

    const [peer] = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.id, parsed.data.peerId))
      .limit(1);

    if (!peer) {
      throw new NotFoundError('Không tìm thấy sinh viên để bắt đầu trò chuyện.');
    }

    const matchCondition = and(
      eq(chatThreads.participantAId, participantAId),
      eq(chatThreads.participantBId, participantBId),
      contextPostId
        ? eq(chatThreads.contextPostId, contextPostId)
        : isNull(chatThreads.contextPostId)
    );

    const [existing] = await db
      .select({ id: chatThreads.id })
      .from(chatThreads)
      .where(matchCondition)
      .limit(1);

    let threadId = existing?.id;

    if (!threadId) {
      try {
        const [created] = await db
          .insert(chatThreads)
          .values({
            participantAId,
            participantBId,
            contextPostId,
            contextCompanyId,
          })
          .returning({ id: chatThreads.id });
        threadId = created.id;
      } catch (error) {
        if (!isUniqueViolationError(error)) {
          throw error;
        }
        const [raced] = await db
          .select({ id: chatThreads.id })
          .from(chatThreads)
          .where(matchCondition)
          .limit(1);
        if (!raced) {
          throw error;
        }
        threadId = raced.id;
      }
    }

    const now = new Date();
    await db
      .insert(chatThreadReads)
      .values({
        threadId,
        userId: user.id,
        lastReadAt: now,
      })
      .onConflictDoUpdate({
        target: [chatThreadReads.threadId, chatThreadReads.userId],
        set: { lastReadAt: now },
      });

    revalidatePath('/messages');

    return {
      ok: true,
      data: { threadId },
    };
  } catch (error) {
    return mapActionError(error, 'Không thể mở cuộc trò chuyện. Vui lòng thử lại.');
  }
}

export async function sendMessageAction(input: unknown): Promise<ActionResult<ChatMessage>> {
  try {
    const { user, profile } = await requireOnboardedUser({ mode: 'throw' });
    const parsed = sendMessageWithThreadSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const profileCardSnapshot: ProfileCardSnapshot | null = parsed.data.includeProfileCard
      ? {
          fullName: profile.fullName,
          university: profile.university,
          major: profile.major,
          yearLabel: profile.yearLabel,
          skills: [...profile.skills],
          reputationPoints: profile.reputationPoints,
        }
      : null;

    const db = getDb();
    const message = await db.transaction(async (tx) => {
      const [thread] = await tx
        .select({
          id: chatThreads.id,
          participantAId: chatThreads.participantAId,
          participantBId: chatThreads.participantBId,
        })
        .from(chatThreads)
        .where(eq(chatThreads.id, parsed.data.threadId))
        .limit(1);

      if (!thread) {
        throw new NotFoundError('Không tìm thấy cuộc trò chuyện.');
      }

      if (thread.participantAId !== user.id && thread.participantBId !== user.id) {
        throw new ForbiddenError('Bạn không phải thành viên của cuộc trò chuyện này.');
      }

      const [created] = await tx
        .insert(chatMessages)
        .values({
          threadId: parsed.data.threadId,
          senderId: user.id,
          body: parsed.data.text,
          profileCardSnapshot,
        })
        .returning();

      await tx
        .update(chatThreads)
        .set({ updatedAt: created.sentAt })
        .where(eq(chatThreads.id, parsed.data.threadId));

      await tx
        .insert(chatThreadReads)
        .values({
          threadId: parsed.data.threadId,
          userId: user.id,
          lastReadAt: created.sentAt,
        })
        .onConflictDoUpdate({
          target: [chatThreadReads.threadId, chatThreadReads.userId],
          set: { lastReadAt: created.sentAt },
        });

      const mapped: ChatMessage = {
        id: created.id,
        sender: 'me',
        senderId: created.senderId,
        text: created.body,
        sentAt: created.sentAt.toISOString(),
        ...(created.profileCardSnapshot ? { profileCard: created.profileCardSnapshot } : {}),
      };

      return mapped;
    });

    revalidatePath('/messages');

    return {
      ok: true,
      data: message,
    };
  } catch (error) {
    return mapActionError(error, 'Không thể gửi tin nhắn. Vui lòng thử lại.');
  }
}

export async function markThreadReadAction(threadId: unknown): Promise<ActionResult<void>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw' });
    const parsed = uuidSchema.safeParse(threadId);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const db = getDb();
    const [thread] = await db
      .select({
        id: chatThreads.id,
        participantAId: chatThreads.participantAId,
        participantBId: chatThreads.participantBId,
      })
      .from(chatThreads)
      .where(eq(chatThreads.id, parsed.data))
      .limit(1);

    if (!thread) {
      throw new NotFoundError('Không tìm thấy cuộc trò chuyện.');
    }

    if (thread.participantAId !== user.id && thread.participantBId !== user.id) {
      throw new ForbiddenError('Bạn không phải thành viên của cuộc trò chuyện này.');
    }

    const now = new Date();
    await db
      .insert(chatThreadReads)
      .values({
        threadId: parsed.data,
        userId: user.id,
        lastReadAt: now,
      })
      .onConflictDoUpdate({
        target: [chatThreadReads.threadId, chatThreadReads.userId],
        set: { lastReadAt: now },
      });

    revalidatePath('/messages');
    revalidatePath('/', 'layout');

    return {
      ok: true,
      data: undefined,
    };
  } catch (error) {
    return mapActionError(error, 'Không thể đánh dấu đã đọc. Vui lòng thử lại.');
  }
}
