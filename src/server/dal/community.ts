import 'server-only';

import { and, asc, desc, eq, gt, inArray, type SQL } from 'drizzle-orm';
import { computePostOverallRating } from '@/domain/jobLogic';
import { uuidSchema } from '@/domain/schemas';
import type {
  CommunityPost,
  Company,
  CriteriaRatings,
  PostComment,
  StudentAnchorZone,
} from '@/domain/types';
import { type AppDatabase, getDb } from '@/server/db';
import { withDbRetry } from '@/server/db/retry';
import {
  anchorZones,
  communityPosts,
  companies,
  companyPhotos,
  jobListings,
  postComments,
  postHelpfulVotes,
  profiles,
  type CommunityPostRow,
  type CompanyPhotoRow,
  type CompanyRow,
} from '@/server/db/schema';

export type DrizzleTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];
export type DrizzleDbOrTx = AppDatabase | DrizzleTransaction;

interface PostWithAuthorRow {
  post: CommunityPostRow;
  authorName: string | null;
  authorUniversity: string | null;
  authorReputationPoints: number | null;
}

interface CommentWithAuthorRow {
  id: string;
  postId: string;
  content: string;
  createdAt: Date;
  authorName: string | null;
  authorUniversity: string | null;
}

export function mapCompanyRow(row: CompanyRow, photos: CompanyPhotoRow[]): Company {
  const sortedPhotos = [...photos]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((photo) => ({
      id: photo.id,
      url: photo.url,
      caption: photo.caption,
    }));

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    address: row.address,
    district: row.district,
    lat: row.lat,
    lng: row.lng,
    trustScore: Number(row.trustScore),
    reviewCount: row.reviewCount,
    mapVerified: row.mapVerified,
    businessLicenseCode: row.businessLicenseCode ?? null,
    businessLicenseVerified: row.businessLicenseVerified,
    warningFlag: row.warningFlag ?? null,
    photos: sortedPhotos,
    ...(row.videoPreview ? { videoPreview: row.videoPreview } : {}),
  };
}

export async function loadCompaniesWithPhotos(db: AppDatabase = getDb()): Promise<Company[]> {
  const [companyRows, photoRows] = await withDbRetry(() =>
    Promise.all([
      db.select().from(companies).orderBy(asc(companies.name)),
      db.select().from(companyPhotos).orderBy(asc(companyPhotos.sortOrder)),
    ])
  );

  const photosByCompanyId = new Map<string, CompanyPhotoRow[]>();
  for (const photo of photoRows) {
    const list = photosByCompanyId.get(photo.companyId);
    if (list) {
      list.push(photo);
    } else {
      photosByCompanyId.set(photo.companyId, [photo]);
    }
  }

  return companyRows.map((row) => mapCompanyRow(row, photosByCompanyId.get(row.id) ?? []));
}

export async function loadCompaniesWithPhotosByIds(
  companyIds: readonly string[],
  db: AppDatabase = getDb()
): Promise<Company[]> {
  const validIds = Array.from(new Set(companyIds.filter((id) => uuidSchema.safeParse(id).success)));
  if (validIds.length === 0) {
    return [];
  }

  const [companyRows, photoRows] = await withDbRetry(() =>
    Promise.all([
      db
        .select()
        .from(companies)
        .where(inArray(companies.id, validIds))
        .orderBy(asc(companies.name)),
      db
        .select()
        .from(companyPhotos)
        .where(inArray(companyPhotos.companyId, validIds))
        .orderBy(asc(companyPhotos.sortOrder)),
    ])
  );

  const photosByCompanyId = new Map<string, CompanyPhotoRow[]>();
  for (const photo of photoRows) {
    const list = photosByCompanyId.get(photo.companyId);
    if (list) {
      list.push(photo);
    } else {
      photosByCompanyId.set(photo.companyId, [photo]);
    }
  }

  return companyRows.map((row) => mapCompanyRow(row, photosByCompanyId.get(row.id) ?? []));
}

function extractCriteriaRatings(
  row: Pick<
    CommunityPostRow,
    | 'ratingSalaryTransparency'
    | 'ratingEnvironment'
    | 'ratingScheduleFlexibility'
    | 'ratingBenefits'
    | 'ratingJobQuality'
  >
): CriteriaRatings | undefined {
  if (
    row.ratingSalaryTransparency === null ||
    row.ratingEnvironment === null ||
    row.ratingScheduleFlexibility === null ||
    row.ratingBenefits === null ||
    row.ratingJobQuality === null
  ) {
    return undefined;
  }

  return {
    salaryTransparency: row.ratingSalaryTransparency,
    environment: row.ratingEnvironment,
    scheduleFlexibility: row.ratingScheduleFlexibility,
    benefits: row.ratingBenefits,
    jobQuality: row.ratingJobQuality,
  };
}

async function queryHydratedCommunityPosts(
  viewerUserId: string,
  whereClause?: SQL
): Promise<CommunityPost[]> {
  const db = getDb();

  const postRows: PostWithAuthorRow[] = await withDbRetry(() => {
    const baseQuery = db
      .select({
        post: communityPosts,
        authorName: profiles.fullName,
        authorUniversity: profiles.university,
        authorReputationPoints: profiles.reputationPoints,
      })
      .from(communityPosts)
      .leftJoin(profiles, eq(communityPosts.authorId, profiles.id));

    return whereClause
      ? baseQuery.where(whereClause).orderBy(desc(communityPosts.createdAt))
      : baseQuery.orderBy(desc(communityPosts.createdAt));
  });

  if (postRows.length === 0) {
    return [];
  }

  const postIds = postRows.map((item) => item.post.id);
  const validViewerId = uuidSchema.safeParse(viewerUserId).success ? viewerUserId : null;

  const [commentRows, voteRows] = await withDbRetry(() =>
    Promise.all([
      db
        .select({
          id: postComments.id,
          postId: postComments.postId,
          content: postComments.content,
          createdAt: postComments.createdAt,
          authorName: profiles.fullName,
          authorUniversity: profiles.university,
        })
        .from(postComments)
        .leftJoin(profiles, eq(postComments.authorId, profiles.id))
        .where(inArray(postComments.postId, postIds))
        .orderBy(asc(postComments.createdAt)),
      validViewerId
        ? db
            .select({ postId: postHelpfulVotes.postId })
            .from(postHelpfulVotes)
            .where(
              and(
                eq(postHelpfulVotes.userId, validViewerId),
                inArray(postHelpfulVotes.postId, postIds)
              )
            )
        : Promise.resolve([]),
    ])
  );

  const commentsByPostId = new Map<string, PostComment[]>();
  for (const comment of commentRows as CommentWithAuthorRow[]) {
    const mapped: PostComment = {
      id: comment.id,
      authorName: comment.authorName ?? 'Sinh viên',
      authorUniversity: comment.authorUniversity ?? 'Chưa cập nhật',
      content: comment.content,
      createdAt: comment.createdAt.toISOString(),
    };
    const existing = commentsByPostId.get(comment.postId);
    if (existing) {
      existing.push(mapped);
    } else {
      commentsByPostId.set(comment.postId, [mapped]);
    }
  }

  const votedPostIds = new Set(voteRows.map((vote) => vote.postId));

  return postRows.map(({ post, authorName, authorUniversity, authorReputationPoints }) => {
    const criteriaRatings = extractCriteriaRatings(post);

    return {
      id: post.id,
      type: post.type,
      ...(post.companyId ? { companyId: post.companyId } : {}),
      authorId: post.authorId,
      authorName: authorName ?? 'Sinh viên',
      authorUniversity: authorUniversity ?? 'Chưa cập nhật',
      authorReputationPoints: authorReputationPoints ?? 0,
      verifiedWorker: post.verifiedWorker,
      interviewedOnly: post.interviewedOnly,
      title: post.title,
      content: post.content,
      ...(criteriaRatings ? { criteriaRatings } : {}),
      evidenceImages: post.evidenceImages ?? [],
      helpfulCount: post.helpfulCount,
      helpfulByMe: votedPostIds.has(post.id),
      createdAt: post.createdAt.toISOString(),
      comments: commentsByPostId.get(post.id) ?? [],
    };
  });
}

export async function getCommunityPostsByAuthorId(authorId: string): Promise<CommunityPost[]> {
  if (!uuidSchema.safeParse(authorId).success) {
    return [];
  }
  return queryHydratedCommunityPosts(authorId, eq(communityPosts.authorId, authorId));
}

export async function getCommunityPostsByCompanyId(
  viewerUserId: string,
  companyId: string
): Promise<CommunityPost[]> {
  if (!uuidSchema.safeParse(companyId).success) {
    return [];
  }
  return queryHydratedCommunityPosts(viewerUserId, eq(communityPosts.companyId, companyId));
}

export async function getCommunityPostsByIds(
  viewerUserId: string,
  postIds: readonly string[]
): Promise<CommunityPost[]> {
  const validIds = Array.from(new Set(postIds.filter((id) => uuidSchema.safeParse(id).success)));
  if (validIds.length === 0) {
    return [];
  }
  return queryHydratedCommunityPosts(viewerUserId, inArray(communityPosts.id, validIds));
}

export async function getCommunityFeed(
  userId: string,
  opts?: { companyId?: string }
): Promise<{
  posts: CommunityPost[];
  companies: Company[];
  anchorZones: StudentAnchorZone[];
  jobIdByCompanyId: Record<string, string>;
}> {
  const validCompanyId =
    opts?.companyId && uuidSchema.safeParse(opts.companyId).success ? opts.companyId : undefined;

  const db = getDb();
  const now = new Date();

  const [posts, allCompanies, activeJobs, anchorZoneRows] = await Promise.all([
    queryHydratedCommunityPosts(
      userId,
      validCompanyId ? eq(communityPosts.companyId, validCompanyId) : undefined
    ),
    loadCompaniesWithPhotos(db),
    withDbRetry(() =>
      db
        .select({
          id: jobListings.id,
          companyId: jobListings.companyId,
          updatedAt: jobListings.updatedAt,
        })
        .from(jobListings)
        .where(gt(jobListings.expiresAt, now))
        .orderBy(desc(jobListings.updatedAt))
    ),
    withDbRetry(() => db.select().from(anchorZones).orderBy(asc(anchorZones.label))),
  ]);

  const jobIdByCompanyId: Record<string, string> = {};
  for (const job of activeJobs) {
    if (!jobIdByCompanyId[job.companyId]) {
      jobIdByCompanyId[job.companyId] = job.id;
    }
  }

  return {
    posts,
    companies: allCompanies,
    anchorZones: anchorZoneRows.map((row) => ({
      id: row.id,
      label: row.label,
      lat: row.lat,
      lng: row.lng,
    })),
    jobIdByCompanyId,
  };
}

export async function recomputeCompanyTrustScore(
  tx: DrizzleDbOrTx,
  companyId: string
): Promise<void> {
  if (!uuidSchema.safeParse(companyId).success) {
    return;
  }

  const reviewRows = await tx
    .select({
      ratingSalaryTransparency: communityPosts.ratingSalaryTransparency,
      ratingEnvironment: communityPosts.ratingEnvironment,
      ratingScheduleFlexibility: communityPosts.ratingScheduleFlexibility,
      ratingBenefits: communityPosts.ratingBenefits,
      ratingJobQuality: communityPosts.ratingJobQuality,
    })
    .from(communityPosts)
    .where(and(eq(communityPosts.companyId, companyId), eq(communityPosts.type, 'review')));

  const scores: number[] = [];
  for (const row of reviewRows) {
    const ratings = extractCriteriaRatings(row);
    if (!ratings) {
      continue;
    }
    const overall = computePostOverallRating(ratings);
    if (overall > 0) {
      scores.push(overall);
    }
  }

  if (scores.length === 0) {
    await tx
      .update(companies)
      .set({
        trustScore: 0,
        reviewCount: 0,
        updatedAt: new Date(),
      })
      .where(eq(companies.id, companyId));
    return;
  }

  const averageScore = Number(
    (scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1)
  );

  await tx
    .update(companies)
    .set({
      trustScore: averageScore,
      reviewCount: scores.length,
      updatedAt: new Date(),
    })
    .where(eq(companies.id, companyId));
}
