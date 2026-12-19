import 'server-only';

import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import { cache } from 'react';
import { type CommunitySortMode, uuidSchema } from '@/domain/schemas';
import type {
  CommunityPost,
  Company,
  CompanySummary,
  CriteriaRatings,
  PostComment,
  StudentAnchorZone,
} from '@/domain/types';
import { CACHE_TAGS, createCachedLoader } from '@/server/cache/dataCache';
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

export type CompanySummaryRow = Pick<
  CompanyRow,
  | 'id'
  | 'name'
  | 'category'
  | 'address'
  | 'district'
  | 'lat'
  | 'lng'
  | 'trustScore'
  | 'reviewCount'
  | 'mapVerified'
  | 'businessLicenseCode'
  | 'businessLicenseVerified'
  | 'warningFlag'
>;

export function mapCompanySummaryRow(row: CompanySummaryRow): CompanySummary {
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
  };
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
    ...mapCompanySummaryRow(row),
    photos: sortedPhotos,
    ...(row.videoPreview ? { videoPreview: row.videoPreview } : {}),
  };
}

export async function loadCompanyDirectory(db: AppDatabase = getDb()): Promise<CompanySummary[]> {
  const rows = await withDbRetry(() =>
    db
      .select({
        id: companies.id,
        name: companies.name,
        category: companies.category,
        address: companies.address,
        district: companies.district,
        lat: companies.lat,
        lng: companies.lng,
        trustScore: companies.trustScore,
        reviewCount: companies.reviewCount,
        mapVerified: companies.mapVerified,
        businessLicenseCode: companies.businessLicenseCode,
        businessLicenseVerified: companies.businessLicenseVerified,
        warningFlag: companies.warningFlag,
      })
      .from(companies)
      .orderBy(asc(companies.name))
  );

  return rows.map(mapCompanySummaryRow);
}

const loadCachedCompanyDirectoryInternal = createCachedLoader(
  () => loadCompanyDirectory(),
  ['companies-directory-v1'],
  {
    tags: [CACHE_TAGS.COMPANIES_DIRECTORY],
    revalidate: 300,
  }
);

export const getCachedCompanyDirectory = cache(async (): Promise<CompanySummary[]> => {
  return loadCachedCompanyDirectoryInternal();
});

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

export const COMMUNITY_PAGE_SIZE = 20;

export interface CommunityPostsQueryInput {
  companyId?: string;
  sort?: CommunitySortMode;
  search?: string;
  limit?: number;
  offset?: number;
  focusPostId?: string;
}

const OVERALL_RATING_SQL = sql<number>`((${communityPosts.ratingSalaryTransparency} + ${communityPosts.ratingEnvironment} + ${communityPosts.ratingScheduleFlexibility} + ${communityPosts.ratingBenefits} + ${communityPosts.ratingJobQuality}) / 5.0)`;

const HAS_ALL_RATINGS_SQL = and(
  isNotNull(communityPosts.ratingSalaryTransparency),
  isNotNull(communityPosts.ratingEnvironment),
  isNotNull(communityPosts.ratingScheduleFlexibility),
  isNotNull(communityPosts.ratingBenefits),
  isNotNull(communityPosts.ratingJobQuality)
);

function escapeLikePattern(raw: string): string {
  return raw.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

async function hydratePostRows(
  viewerUserId: string,
  postRows: PostWithAuthorRow[]
): Promise<CommunityPost[]> {
  if (postRows.length === 0) {
    return [];
  }

  const db = getDb();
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
      ? baseQuery
          .where(whereClause)
          .orderBy(desc(communityPosts.createdAt), desc(communityPosts.id))
      : baseQuery.orderBy(desc(communityPosts.createdAt), desc(communityPosts.id));
  });

  return hydratePostRows(viewerUserId, postRows);
}

export async function getPaginatedCommunityPosts(
  viewerUserId: string,
  opts?: CommunityPostsQueryInput
): Promise<{ posts: CommunityPost[]; hasMore: boolean }> {
  // shortcut: SQL OFFSET pagination across 5 sort modes up to ~5k posts, switch to polymorphic keyset cursor above 10k posts
  const db = getDb();
  const limit = Math.min(50, Math.max(1, opts?.limit ?? COMMUNITY_PAGE_SIZE));
  const offset = Math.max(0, opts?.offset ?? 0);
  const sort: CommunitySortMode = opts?.sort ?? 'newest';
  const validCompanyId =
    opts?.companyId && uuidSchema.safeParse(opts.companyId).success ? opts.companyId : undefined;
  const trimmedSearch = opts?.search?.trim() ?? '';

  const conditions: SQL[] = [];
  if (validCompanyId) {
    conditions.push(eq(communityPosts.companyId, validCompanyId));
  }
  if (sort === 'questions') {
    conditions.push(eq(communityPosts.type, 'question'));
  } else if (sort === 'warnings') {
    conditions.push(
      or(
        eq(communityPosts.type, 'warning'),
        and(HAS_ALL_RATINGS_SQL, sql`${OVERALL_RATING_SQL} <= 2.5`)
      )!
    );
  }
  if (trimmedSearch.length > 0) {
    const pattern = `%${escapeLikePattern(trimmedSearch)}%`;
    conditions.push(
      or(
        ilike(communityPosts.title, pattern),
        ilike(communityPosts.content, pattern),
        ilike(profiles.fullName, pattern),
        ilike(companies.name, pattern)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const orderByClauses =
    sort === 'rating-desc'
      ? [
          sql`CASE WHEN ${HAS_ALL_RATINGS_SQL} THEN ${OVERALL_RATING_SQL} ELSE -1 END DESC`,
          desc(communityPosts.createdAt),
          desc(communityPosts.id),
        ]
      : sort === 'rating-asc'
        ? [
            sql`CASE WHEN ${communityPosts.type} = 'warning' THEN 0 WHEN ${HAS_ALL_RATINGS_SQL} THEN ${OVERALL_RATING_SQL} ELSE 6 END ASC`,
            desc(communityPosts.createdAt),
            desc(communityPosts.id),
          ]
        : [desc(communityPosts.createdAt), desc(communityPosts.id)];

  const fetchedRows: PostWithAuthorRow[] = await withDbRetry(() => {
    const joined = db
      .select({
        post: communityPosts,
        authorName: profiles.fullName,
        authorUniversity: profiles.university,
        authorReputationPoints: profiles.reputationPoints,
      })
      .from(communityPosts)
      .leftJoin(profiles, eq(communityPosts.authorId, profiles.id));

    const withCompany =
      trimmedSearch.length > 0
        ? joined.leftJoin(companies, eq(communityPosts.companyId, companies.id))
        : joined;

    const filtered = whereClause ? withCompany.where(whereClause) : withCompany;
    return filtered
      .orderBy(...orderByClauses)
      .limit(limit + 1)
      .offset(offset);
  });

  const hasMore = fetchedRows.length > limit;
  const pageRows = hasMore ? fetchedRows.slice(0, limit) : fetchedRows;
  let posts = await hydratePostRows(viewerUserId, pageRows);

  const validFocusPostId =
    offset === 0 && opts?.focusPostId && uuidSchema.safeParse(opts.focusPostId).success
      ? opts.focusPostId
      : undefined;

  if (validFocusPostId && !posts.some((post) => post.id === validFocusPostId)) {
    const [focusedPost] = await getCommunityPostsByIds(viewerUserId, [validFocusPostId]);
    if (focusedPost) {
      posts = [focusedPost, ...posts];
    }
  }

  return { posts, hasMore };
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
  opts?: CommunityPostsQueryInput
): Promise<{
  posts: CommunityPost[];
  hasMore: boolean;
  companies: CompanySummary[];
  anchorZones: StudentAnchorZone[];
  jobIdByCompanyId: Record<string, string>;
}> {
  const db = getDb();
  const now = new Date();

  const [{ posts, hasMore }, allCompanies, activeJobs, anchorZoneRows] = await Promise.all([
    getPaginatedCommunityPosts(userId, {
      ...opts,
      limit: opts?.limit ?? COMMUNITY_PAGE_SIZE,
      offset: opts?.offset ?? 0,
    }),
    getCachedCompanyDirectory(),
    withDbRetry(() =>
      db
        .selectDistinctOn([jobListings.companyId], {
          id: jobListings.id,
          companyId: jobListings.companyId,
        })
        .from(jobListings)
        .where(gt(jobListings.expiresAt, now))
        .orderBy(asc(jobListings.companyId), desc(jobListings.updatedAt))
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
    hasMore,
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

  const [agg] = await tx
    .select({
      reviewCount: sql<number>`count(*)::int`,
      avgScore: sql<
        number | string | null
      >`round(avg((${communityPosts.ratingSalaryTransparency} + ${communityPosts.ratingEnvironment} + ${communityPosts.ratingScheduleFlexibility} + ${communityPosts.ratingBenefits} + ${communityPosts.ratingJobQuality}) / 5.0)::numeric, 1)`,
    })
    .from(communityPosts)
    .where(
      and(
        eq(communityPosts.companyId, companyId),
        eq(communityPosts.type, 'review'),
        isNotNull(communityPosts.ratingSalaryTransparency),
        isNotNull(communityPosts.ratingEnvironment),
        isNotNull(communityPosts.ratingScheduleFlexibility),
        isNotNull(communityPosts.ratingBenefits),
        isNotNull(communityPosts.ratingJobQuality)
      )
    );

  const reviewCount = Number(agg?.reviewCount ?? 0);
  const rawAvg = agg?.avgScore !== null && agg?.avgScore !== undefined ? Number(agg.avgScore) : 0;
  const averageScore = reviewCount > 0 && Number.isFinite(rawAvg) ? Number(rawAvg.toFixed(1)) : 0;

  await tx
    .update(companies)
    .set({
      trustScore: reviewCount > 0 ? averageScore : 0,
      reviewCount,
      updatedAt: new Date(),
    })
    .where(eq(companies.id, companyId));
}
