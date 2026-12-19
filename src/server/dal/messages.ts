import 'server-only';

import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { cache } from 'react';
import { uuidSchema } from '@/domain/schemas';
import type {
  ChatMessage,
  ChatThread,
  MessageContextCompany,
  MessageContextPost,
} from '@/domain/types';
import { getDb } from '@/server/db';
import { withDbRetry } from '@/server/db/retry';
import {
  chatMessages,
  chatThreadReads,
  chatThreads,
  communityPosts,
  companies,
  jobListings,
  profiles,
  type ChatMessageRow,
} from '@/server/db/schema';
import { ForbiddenError, NotFoundError } from './errors';

const INITIAL_MESSAGES_PER_THREAD = 50;

export function canonicalizeParticipantPair(
  userA: string,
  userB: string
): { participantAId: string; participantBId: string } {
  const parsedA = uuidSchema.safeParse(userA);
  const parsedB = uuidSchema.safeParse(userB);
  if (!parsedA.success || !parsedB.success) {
    throw new Error('Participant IDs must be valid UUIDs');
  }

  const normalizedA = parsedA.data.toLowerCase();
  const normalizedB = parsedB.data.toLowerCase();

  if (normalizedA === normalizedB) {
    throw new ForbiddenError('Cannot create a chat thread with yourself');
  }

  return normalizedA < normalizedB
    ? { participantAId: normalizedA, participantBId: normalizedB }
    : { participantAId: normalizedB, participantBId: normalizedA };
}

export function computeUnreadCount(
  messages: ReadonlyArray<{ senderId: string; sentAt: Date | string }>,
  userId: string,
  lastReadAt: Date | string | null | undefined
): number {
  const peerMessages = messages.filter((message) => message.senderId !== userId);
  if (peerMessages.length === 0) {
    return 0;
  }

  if (!lastReadAt) {
    return peerMessages.length;
  }

  const lastReadMs = lastReadAt instanceof Date ? lastReadAt.getTime() : Date.parse(lastReadAt);
  if (Number.isNaN(lastReadMs)) {
    return peerMessages.length;
  }

  let unread = 0;
  for (const message of peerMessages) {
    const sentMs =
      message.sentAt instanceof Date ? message.sentAt.getTime() : Date.parse(message.sentAt);
    if (!Number.isNaN(sentMs) && sentMs > lastReadMs) {
      unread += 1;
    }
  }

  return unread;
}

function mapChatMessageRow(row: ChatMessageRow, viewerUserId: string): ChatMessage {
  return {
    id: row.id,
    sender: row.senderId === viewerUserId ? 'me' : 'peer',
    senderId: row.senderId,
    text: row.body,
    sentAt: row.sentAt.toISOString(),
    ...(row.profileCardSnapshot ? { profileCard: row.profileCardSnapshot } : {}),
  };
}

export const getUnreadMessagesCount = cache(async (userId: string): Promise<number> => {
  if (!uuidSchema.safeParse(userId).success) {
    return 0;
  }

  const db = getDb();
  const [row] = await withDbRetry(() =>
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(chatMessages)
      .innerJoin(chatThreads, eq(chatMessages.threadId, chatThreads.id))
      .leftJoin(
        chatThreadReads,
        and(eq(chatThreadReads.threadId, chatThreads.id), eq(chatThreadReads.userId, userId))
      )
      .where(
        and(
          or(eq(chatThreads.participantAId, userId), eq(chatThreads.participantBId, userId)),
          ne(chatMessages.senderId, userId),
          or(
            isNull(chatThreadReads.lastReadAt),
            gt(chatMessages.sentAt, chatThreadReads.lastReadAt)
          )
        )
      )
  );

  return Number(row?.count ?? 0);
});

export interface MessagesPageData {
  threads: ChatThread[];
  unreadTotal: number;
  contextJobIdByCompanyId: Record<string, string>;
  companies: MessageContextCompany[];
  posts: MessageContextPost[];
}

async function loadHydratedThreadsForUser(
  userId: string,
  includeContext: boolean
): Promise<MessagesPageData> {
  if (!uuidSchema.safeParse(userId).success) {
    return {
      threads: [],
      unreadTotal: 0,
      contextJobIdByCompanyId: {},
      companies: [],
      posts: [],
    };
  }

  const db = getDb();
  const threadRows = await withDbRetry(() =>
    db
      .select()
      .from(chatThreads)
      .where(or(eq(chatThreads.participantAId, userId), eq(chatThreads.participantBId, userId)))
  );

  if (threadRows.length === 0) {
    return {
      threads: [],
      unreadTotal: 0,
      contextJobIdByCompanyId: {},
      companies: [],
      posts: [],
    };
  }

  const threadIds = threadRows.map((thread) => thread.id);
  const peerIds = Array.from(
    new Set(
      threadRows.map((thread) =>
        thread.participantAId === userId ? thread.participantBId : thread.participantAId
      )
    )
  );
  const contextCompanyIds = Array.from(
    new Set(
      threadRows
        .map((thread) => thread.contextCompanyId)
        .filter((companyId): companyId is string => Boolean(companyId))
    )
  );
  const contextPostIds = Array.from(
    new Set(
      threadRows
        .map((thread) => thread.contextPostId)
        .filter((postId): postId is string => Boolean(postId))
    )
  );

  const now = new Date();

  const [
    peerProfiles,
    peerReviewRows,
    messageRows,
    unreadRows,
    activeContextJobs,
    contextCompanies,
    contextPosts,
  ] = await Promise.all([
    withDbRetry(() =>
      db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          yearLabel: profiles.yearLabel,
          major: profiles.major,
          university: profiles.university,
        })
        .from(profiles)
        .where(inArray(profiles.id, peerIds))
    ),
    withDbRetry(() =>
      db
        .select({ authorId: communityPosts.authorId })
        .from(communityPosts)
        .where(and(inArray(communityPosts.authorId, peerIds), eq(communityPosts.type, 'review')))
        .groupBy(communityPosts.authorId)
    ),
    withDbRetry(() => {
      // Per-thread top-N via window function so a busy thread cannot starve quieter ones.
      const ranked = db
        .select({
          id: chatMessages.id,
          rank: sql<number>`row_number() over (partition by ${chatMessages.threadId} order by ${chatMessages.sentAt} desc, ${chatMessages.id} desc)`.as(
            'rank'
          ),
        })
        .from(chatMessages)
        .where(inArray(chatMessages.threadId, threadIds))
        .as('ranked_messages');

      return db
        .select(getTableColumns(chatMessages))
        .from(chatMessages)
        .innerJoin(ranked, eq(ranked.id, chatMessages.id))
        .where(lte(ranked.rank, INITIAL_MESSAGES_PER_THREAD))
        .orderBy(asc(chatMessages.sentAt));
    }),
    withDbRetry(() =>
      db
        .select({ threadId: chatMessages.threadId, unread: sql<number>`count(*)::int` })
        .from(chatMessages)
        .leftJoin(
          chatThreadReads,
          and(
            eq(chatThreadReads.threadId, chatMessages.threadId),
            eq(chatThreadReads.userId, userId)
          )
        )
        .where(
          and(
            inArray(chatMessages.threadId, threadIds),
            ne(chatMessages.senderId, userId),
            or(
              isNull(chatThreadReads.lastReadAt),
              gt(chatMessages.sentAt, chatThreadReads.lastReadAt)
            )
          )
        )
        .groupBy(chatMessages.threadId)
    ),
    contextCompanyIds.length > 0
      ? withDbRetry(() =>
          db
            .select({
              id: jobListings.id,
              companyId: jobListings.companyId,
              updatedAt: jobListings.updatedAt,
            })
            .from(jobListings)
            .where(
              and(inArray(jobListings.companyId, contextCompanyIds), gt(jobListings.expiresAt, now))
            )
            .orderBy(desc(jobListings.updatedAt))
        )
      : Promise.resolve([]),
    includeContext && contextCompanyIds.length > 0
      ? withDbRetry(() =>
          db
            .select({
              id: companies.id,
              name: companies.name,
              trustScore: companies.trustScore,
              reviewCount: companies.reviewCount,
            })
            .from(companies)
            .where(inArray(companies.id, contextCompanyIds))
        )
      : Promise.resolve([]),
    includeContext && contextPostIds.length > 0
      ? withDbRetry(() =>
          db
            .select({
              id: communityPosts.id,
              title: communityPosts.title,
            })
            .from(communityPosts)
            .where(inArray(communityPosts.id, contextPostIds))
        )
      : Promise.resolve([]),
  ]);

  const peerById = new Map(peerProfiles.map((profile) => [profile.id, profile]));
  const reviewedPeerIds = new Set(peerReviewRows.map((row) => row.authorId));
  const unreadByThreadId = new Map(unreadRows.map((row) => [row.threadId, Number(row.unread)]));

  const messagesByThreadId = new Map<string, ChatMessageRow[]>();
  for (const message of messageRows) {
    const existing = messagesByThreadId.get(message.threadId);
    if (existing) {
      existing.push(message);
    } else {
      messagesByThreadId.set(message.threadId, [message]);
    }
  }

  const contextJobIdByCompanyId: Record<string, string> = {};
  for (const job of activeContextJobs) {
    if (!contextJobIdByCompanyId[job.companyId]) {
      contextJobIdByCompanyId[job.companyId] = job.id;
    }
  }

  const sortableThreads = threadRows.map((thread) => {
    const peerId = thread.participantAId === userId ? thread.participantBId : thread.participantAId;
    const peer = peerById.get(peerId);
    const rawMessages = messagesByThreadId.get(thread.id) ?? [];
    const mappedMessages = rawMessages.map((msg) => mapChatMessageRow(msg, userId));
    const unreadCount = unreadByThreadId.get(thread.id) ?? 0;

    const roleParts = [peer?.yearLabel, peer?.major].filter((part): part is string =>
      Boolean(part && part.trim().length > 0)
    );
    const peerRoleLabel =
      roleParts.length > 0 ? roleParts.join(' • ') : (peer?.university ?? 'Sinh viên');

    const latestActivityMs =
      rawMessages.length > 0
        ? rawMessages[rawMessages.length - 1].sentAt.getTime()
        : thread.updatedAt.getTime();

    const chatThread: ChatThread = {
      id: thread.id,
      peerId,
      peerName: peer?.fullName ?? 'Sinh viên',
      peerRoleLabel,
      peerHasReviewed: reviewedPeerIds.has(peerId),
      ...(thread.contextPostId ? { contextPostId: thread.contextPostId } : {}),
      ...(thread.contextCompanyId ? { contextCompanyId: thread.contextCompanyId } : {}),
      unreadCount,
      messages: mappedMessages,
    };

    return { chatThread, latestActivityMs };
  });

  sortableThreads.sort((a, b) => b.latestActivityMs - a.latestActivityMs);

  const threads = sortableThreads.map((entry) => entry.chatThread);
  const unreadTotal = threads.reduce((sum, thread) => sum + thread.unreadCount, 0);

  return {
    threads,
    unreadTotal,
    contextJobIdByCompanyId,
    companies: contextCompanies,
    posts: contextPosts,
  };
}

export async function getThreadsForUser(userId: string): Promise<{
  threads: ChatThread[];
  unreadTotal: number;
  contextJobIdByCompanyId: Record<string, string>;
}> {
  const { threads, unreadTotal, contextJobIdByCompanyId } = await loadHydratedThreadsForUser(
    userId,
    false
  );
  return { threads, unreadTotal, contextJobIdByCompanyId };
}

export async function getMessagesPageData(userId: string): Promise<MessagesPageData> {
  return loadHydratedThreadsForUser(userId, true);
}

export async function getThreadMessagesForUser(
  userId: string,
  threadId: string,
  afterIso?: string
): Promise<ChatMessage[]> {
  if (!uuidSchema.safeParse(threadId).success) {
    throw new NotFoundError('Chat thread not found');
  }
  if (!uuidSchema.safeParse(userId).success) {
    throw new ForbiddenError('Access denied to chat thread');
  }

  const db = getDb();
  const afterDate = afterIso ? new Date(afterIso) : null;
  const messageJoin =
    afterDate && !Number.isNaN(afterDate.getTime())
      ? and(eq(chatMessages.threadId, chatThreads.id), gt(chatMessages.sentAt, afterDate))
      : eq(chatMessages.threadId, chatThreads.id);

  // Single round-trip: thread membership + new messages (message is null when there are none yet).
  const rows = await withDbRetry(() =>
    db
      .select({
        participantAId: chatThreads.participantAId,
        participantBId: chatThreads.participantBId,
        message: chatMessages,
      })
      .from(chatThreads)
      .leftJoin(chatMessages, messageJoin)
      .where(eq(chatThreads.id, threadId))
      .orderBy(asc(chatMessages.sentAt))
  );

  if (rows.length === 0) {
    throw new NotFoundError('Chat thread not found');
  }

  const { participantAId, participantBId } = rows[0];
  if (participantAId !== userId && participantBId !== userId) {
    throw new ForbiddenError('You are not a participant in this thread');
  }

  return rows
    .filter((row): row is typeof row & { message: ChatMessageRow } => row.message !== null)
    .map((row) => mapChatMessageRow(row.message, userId));
}
