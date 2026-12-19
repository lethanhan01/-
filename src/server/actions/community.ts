'use server';

import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import {
  addCommentSchema,
  createQaOrWarningPostSchema,
  createReviewPostSchema,
  uuidSchema,
} from '@/domain/schemas';
import { CACHE_TAGS, invalidateCacheTag } from '@/server/cache/dataCache';
import { requireOnboardedUser } from '@/server/dal/auth';
import { recomputeCompanyTrustScore } from '@/server/dal/community';
import { NotFoundError } from '@/server/dal/errors';
import { getDb } from '@/server/db';
import {
  communityPosts,
  companies,
  postComments,
  postHelpfulVotes,
  profiles,
} from '@/server/db/schema';
import { assertOwnedStoragePath, resolvePublicEvidenceUrl } from '@/server/supabase/storage';
import type { ActionResult } from './types';
import { mapActionError, validationErrorResult } from './validation';

const addCommentWithPostIdSchema = addCommentSchema.extend({
  postId: uuidSchema,
});

function resolveValidatedEvidenceUrls(userId: string, rawPaths: string[]): string[] {
  const urls: string[] = [];
  for (const storagePath of rawPaths) {
    assertOwnedStoragePath(userId, storagePath);
    urls.push(resolvePublicEvidenceUrl(storagePath));
  }
  return urls;
}

export async function createPostAction(input: unknown): Promise<ActionResult<{ postId: string }>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw' });

    if (!input || typeof input !== 'object') {
      return {
        ok: false,
        error: 'Dữ liệu bài viết không hợp lệ.',
      };
    }

    const record = input as Record<string, unknown>;
    const rawType = record.type;
    const isReview = rawType === 'review' || (rawType === undefined && 'criteriaRatings' in record);

    if (isReview) {
      const parsed = createReviewPostSchema.safeParse(input);
      if (!parsed.success) {
        return validationErrorResult(parsed.error);
      }

      let evidenceUrls: string[];
      try {
        evidenceUrls = resolveValidatedEvidenceUrls(user.id, parsed.data.evidenceImages);
      } catch {
        return {
          ok: false,
          error: 'Đường dẫn ảnh minh chứng không hợp lệ hoặc không thuộc quyền sở hữu của bạn.',
        };
      }

      const db = getDb();
      const postId = await db.transaction(async (tx) => {
        const [company] = await tx
          .select({ id: companies.id })
          .from(companies)
          .where(eq(companies.id, parsed.data.companyId))
          .limit(1);

        if (!company) {
          throw new NotFoundError('Không tìm thấy doanh nghiệp được chọn.');
        }

        const [created] = await tx
          .insert(communityPosts)
          .values({
            type: 'review',
            companyId: parsed.data.companyId,
            authorId: user.id,
            verifiedWorker: parsed.data.verifiedWorker,
            interviewedOnly: parsed.data.interviewedOnly,
            title: parsed.data.title,
            content: parsed.data.content,
            ratingSalaryTransparency: parsed.data.criteriaRatings.salaryTransparency,
            ratingEnvironment: parsed.data.criteriaRatings.environment,
            ratingScheduleFlexibility: parsed.data.criteriaRatings.scheduleFlexibility,
            ratingBenefits: parsed.data.criteriaRatings.benefits,
            ratingJobQuality: parsed.data.criteriaRatings.jobQuality,
            evidenceImages: evidenceUrls,
          })
          .returning({ id: communityPosts.id });

        await tx
          .update(profiles)
          .set({
            reputationPoints: sql`${profiles.reputationPoints} + 10`,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, user.id));

        await recomputeCompanyTrustScore(tx, parsed.data.companyId);

        return created.id;
      });

      invalidateCacheTag(CACHE_TAGS.COMPANIES_DIRECTORY);
      revalidatePath('/community');
      revalidatePath('/');
      revalidatePath('/profile');
      revalidatePath('/jobs', 'layout');

      return {
        ok: true,
        data: { postId },
      };
    }

    if (rawType !== 'question' && rawType !== 'warning') {
      return {
        ok: false,
        error: 'Loại bài viết không hợp lệ.',
        fieldErrors: { type: ['Loại bài viết phải là review, question hoặc warning'] },
      };
    }

    const parsed = createQaOrWarningPostSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    let evidenceUrls: string[];
    try {
      evidenceUrls = resolveValidatedEvidenceUrls(user.id, parsed.data.evidenceImages);
    } catch {
      return {
        ok: false,
        error: 'Đường dẫn ảnh minh chứng không hợp lệ hoặc không thuộc quyền sở hữu của bạn.',
      };
    }

    const db = getDb();
    const postId = await db.transaction(async (tx) => {
      if (parsed.data.companyId) {
        const [company] = await tx
          .select({ id: companies.id })
          .from(companies)
          .where(eq(companies.id, parsed.data.companyId))
          .limit(1);

        if (!company) {
          throw new NotFoundError('Không tìm thấy doanh nghiệp được chọn.');
        }
      }

      const [created] = await tx
        .insert(communityPosts)
        .values({
          type: parsed.data.type,
          companyId: parsed.data.companyId ?? null,
          authorId: user.id,
          verifiedWorker: false,
          interviewedOnly: false,
          title: parsed.data.title,
          content: parsed.data.content,
          evidenceImages: evidenceUrls,
        })
        .returning({ id: communityPosts.id });

      await tx
        .update(profiles)
        .set({
          reputationPoints: sql`${profiles.reputationPoints} + 5`,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, user.id));

      return created.id;
    });

    if (parsed.data.companyId) {
      invalidateCacheTag(CACHE_TAGS.COMPANIES_DIRECTORY);
    }
    revalidatePath('/community');
    revalidatePath('/');
    revalidatePath('/profile');
    revalidatePath('/jobs', 'layout');

    return {
      ok: true,
      data: { postId },
    };
  } catch (error) {
    return mapActionError(error, 'Không thể đăng bài viết. Vui lòng thử lại.');
  }
}

export async function addCommentAction(
  input: unknown
): Promise<ActionResult<{ commentId: string }>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw', verification: 'claims' });
    const parsed = addCommentWithPostIdSchema.safeParse(input);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const db = getDb();
    const [post] = await db
      .select({ id: communityPosts.id })
      .from(communityPosts)
      .where(eq(communityPosts.id, parsed.data.postId))
      .limit(1);

    if (!post) {
      throw new NotFoundError('Không tìm thấy bài viết.');
    }

    const [created] = await db
      .insert(postComments)
      .values({
        postId: parsed.data.postId,
        authorId: user.id,
        content: parsed.data.content,
      })
      .returning({ id: postComments.id });

    revalidatePath('/community');
    revalidatePath('/jobs', 'layout');
    revalidatePath('/profile');

    return {
      ok: true,
      data: { commentId: created.id },
    };
  } catch (error) {
    return mapActionError(error, 'Không thể gửi bình luận. Vui lòng thử lại.');
  }
}

export async function toggleHelpfulAction(
  postId: unknown
): Promise<ActionResult<{ helpfulByMe: boolean; helpfulCount: number }>> {
  try {
    const { user } = await requireOnboardedUser({ mode: 'throw', verification: 'claims' });
    const parsed = uuidSchema.safeParse(postId);
    if (!parsed.success) {
      return validationErrorResult(parsed.error);
    }

    const validPostId = parsed.data;
    const db = getDb();
    const result = await db.transaction(async (tx) => {
      const [post] = await tx
        .select({ id: communityPosts.id })
        .from(communityPosts)
        .where(eq(communityPosts.id, validPostId))
        .limit(1);

      if (!post) {
        throw new NotFoundError('Không tìm thấy bài viết.');
      }

      const deleted = await tx
        .delete(postHelpfulVotes)
        .where(and(eq(postHelpfulVotes.postId, validPostId), eq(postHelpfulVotes.userId, user.id)))
        .returning({ postId: postHelpfulVotes.postId });

      let helpfulByMe: boolean;
      if (deleted.length > 0) {
        helpfulByMe = false;
      } else {
        await tx
          .insert(postHelpfulVotes)
          .values({
            postId: validPostId,
            userId: user.id,
          })
          .onConflictDoNothing();
        helpfulByMe = true;
      }

      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(postHelpfulVotes)
        .where(eq(postHelpfulVotes.postId, validPostId));

      const helpfulCount = Number(countRow?.count ?? 0);

      await tx
        .update(communityPosts)
        .set({ helpfulCount })
        .where(eq(communityPosts.id, validPostId));

      return { helpfulByMe, helpfulCount };
    });

    revalidatePath('/community');
    revalidatePath('/jobs', 'layout');
    revalidatePath('/profile');

    return {
      ok: true,
      data: result,
    };
  } catch (error) {
    return mapActionError(error, 'Không thể cập nhật bình chọn hữu ích. Vui lòng thử lại.');
  }
}
