import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { ProfileCardSnapshot, WorkplaceVideoPreview } from '@/domain/types';

export const weekdayEnum = pgEnum('weekday', ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export const jobStatusEnum = pgEnum('job_status', ['new', 'urgent']);
export const shiftPeriodEnum = pgEnum('shift_period', [
  'morning',
  'afternoon',
  'evening',
  'weekend',
]);
export const postTypeEnum = pgEnum('post_type', ['review', 'question', 'warning']);
export const applicationStatusEnum = pgEnum('application_status', ['submitted', 'reviewing']);

export const anchorZones = pgTable('anchor_zones', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
});

export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').primaryKey(),
    fullName: text('full_name').notNull(),
    university: text('university').notNull(),
    major: text('major').notNull(),
    yearLabel: text('year_label').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull().unique(),
    skills: text('skills')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    bio: text('bio').notNull().default(''),
    reputationPoints: integer('reputation_points').notNull().default(0),
    verifiedStudent: boolean('verified_student').notNull().default(false),
    scheduleSetupCompleted: boolean('schedule_setup_completed').notNull().default(false),
    anchorLabel: text('anchor_label'),
    anchorLat: doublePrecision('anchor_lat'),
    anchorLng: doublePrecision('anchor_lng'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'profiles_anchor_point_consistency_check',
      sql`(${table.anchorLabel} IS NULL AND ${table.anchorLat} IS NULL AND ${table.anchorLng} IS NULL) OR (${table.anchorLabel} IS NOT NULL AND length(btrim(${table.anchorLabel})) > 0 AND ${table.anchorLat} IS NOT NULL AND ${table.anchorLat} >= -90 AND ${table.anchorLat} <= 90 AND ${table.anchorLng} IS NOT NULL AND ${table.anchorLng} >= -180 AND ${table.anchorLng} <= 180)`
    ),
  ]
);

export const studentBusyBlocks = pgTable(
  'student_busy_blocks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    weekday: weekdayEnum('weekday').notNull(),
    startMinute: smallint('start_minute').notNull(),
    endMinute: smallint('end_minute').notNull(),
  },
  (table) => [
    check(
      'student_busy_blocks_minute_range_check',
      sql`${table.startMinute} >= 0 AND ${table.endMinute} <= 1440 AND ${table.startMinute} < ${table.endMinute}`
    ),
    index('student_busy_blocks_profile_weekday_idx').on(table.profileId, table.weekday),
  ]
);

export const companies = pgTable(
  'companies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    address: text('address').notNull(),
    district: text('district').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    trustScore: real('trust_score').notNull().default(0),
    reviewCount: integer('review_count').notNull().default(0),
    mapVerified: boolean('map_verified').notNull().default(false),
    businessLicenseCode: text('business_license_code'),
    businessLicenseVerified: boolean('business_license_verified').notNull().default(false),
    warningFlag: text('warning_flag'),
    videoPreview: jsonb('video_preview').$type<WorkplaceVideoPreview | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('companies_district_idx').on(table.district),
    index('companies_trust_score_idx').on(table.trustScore),
    index('companies_lat_lng_idx').on(table.lat, table.lng),
  ]
);

export const companyPhotos = pgTable(
  'company_photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    caption: text('caption').notNull(),
    sortOrder: smallint('sort_order').notNull().default(0),
  },
  (table) => [index('company_photos_company_id_idx').on(table.companyId)]
);

export const jobListings = pgTable(
  'job_listings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dedupeKey: text('dedupe_key').notNull(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    hourlyWageVnd: integer('hourly_wage_vnd').notNull(),
    payCycle: text('pay_cycle').notNull(),
    description: text('description').notNull(),
    hasWrittenContract: boolean('has_written_contract').notNull().default(true),
    depositRequired: boolean('deposit_required').notNull().default(false),
    holdIdCard: boolean('hold_id_card').notNull().default(false),
    probationNote: text('probation_note').notNull().default(''),
    sourceName: text('source_name').notNull(),
    status: jobStatusEnum('status').notNull().default('new'),
    postedAt: timestamp('posted_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('job_listings_expires_at_idx').on(table.expiresAt),
    index('job_listings_expires_updated_idx').on(table.expiresAt, table.updatedAt),
    index('job_listings_dedupe_key_idx').on(table.dedupeKey),
    index('job_listings_company_id_idx').on(table.companyId),
    index('job_listings_company_expires_updated_idx').on(
      table.companyId,
      table.expiresAt,
      table.updatedAt
    ),
  ]
);

export const jobShifts = pgTable(
  'job_shifts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobListings.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    days: weekdayEnum('days').array().notNull(),
    startHour: smallint('start_hour').notNull(),
    endHour: smallint('end_hour').notNull(),
    period: shiftPeriodEnum('period').notNull(),
  },
  (table) => [
    check(
      'job_shifts_hour_range_check',
      sql`${table.startHour} >= 0 AND ${table.endHour} <= 24 AND ${table.startHour} < ${table.endHour}`
    ),
    index('job_shifts_job_id_idx').on(table.jobId),
  ]
);

export const jobEditHistory = pgTable(
  'job_edit_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobListings.id, { onDelete: 'cascade' }),
    editedAt: timestamp('edited_at', { withTimezone: true }).notNull().defaultNow(),
    note: text('note').notNull(),
  },
  (table) => [index('job_edit_history_job_id_idx').on(table.jobId)]
);

export const communityPosts = pgTable(
  'community_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: postTypeEnum('type').notNull(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'set null' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    verifiedWorker: boolean('verified_worker').notNull().default(false),
    interviewedOnly: boolean('interviewed_only').notNull().default(false),
    title: text('title').notNull(),
    content: text('content').notNull(),
    ratingSalaryTransparency: smallint('rating_salary_transparency'),
    ratingEnvironment: smallint('rating_environment'),
    ratingScheduleFlexibility: smallint('rating_schedule_flexibility'),
    ratingBenefits: smallint('rating_benefits'),
    ratingJobQuality: smallint('rating_job_quality'),
    evidenceImages: text('evidence_images')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    helpfulCount: integer('helpful_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'community_posts_rating_range_check',
      sql`(${table.ratingSalaryTransparency} IS NULL OR (${table.ratingSalaryTransparency} >= 1 AND ${table.ratingSalaryTransparency} <= 5)) AND (${table.ratingEnvironment} IS NULL OR (${table.ratingEnvironment} >= 1 AND ${table.ratingEnvironment} <= 5)) AND (${table.ratingScheduleFlexibility} IS NULL OR (${table.ratingScheduleFlexibility} >= 1 AND ${table.ratingScheduleFlexibility} <= 5)) AND (${table.ratingBenefits} IS NULL OR (${table.ratingBenefits} >= 1 AND ${table.ratingBenefits} <= 5)) AND (${table.ratingJobQuality} IS NULL OR (${table.ratingJobQuality} >= 1 AND ${table.ratingJobQuality} <= 5))`
    ),
    index('community_posts_created_at_idx').on(table.createdAt),
    index('community_posts_company_created_idx').on(table.companyId, table.createdAt),
    index('community_posts_type_created_idx').on(table.type, table.createdAt),
    index('community_posts_author_created_idx').on(table.authorId, table.createdAt),
  ]
);

export const postHelpfulVotes = pgTable(
  'post_helpful_votes',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => communityPosts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.userId] }),
    index('post_helpful_votes_user_post_idx').on(table.userId, table.postId),
  ]
);

export const postComments = pgTable(
  'post_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    postId: uuid('post_id')
      .notNull()
      .references(() => communityPosts.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('post_comments_post_id_idx').on(table.postId)]
);

export const chatThreads = pgTable(
  'chat_threads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    participantAId: uuid('participant_a_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    participantBId: uuid('participant_b_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    contextPostId: uuid('context_post_id').references(() => communityPosts.id, {
      onDelete: 'set null',
    }),
    contextCompanyId: uuid('context_company_id').references(() => companies.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chat_threads_participant_order_check',
      sql`${table.participantAId} < ${table.participantBId}`
    ),
    uniqueIndex('chat_threads_participants_context_uidx').on(
      table.participantAId,
      table.participantBId,
      sql`COALESCE(${table.contextPostId}, '00000000-0000-0000-0000-000000000000'::uuid)`
    ),
    index('chat_threads_participant_b_idx').on(table.participantBId),
  ]
);

export const chatThreadReads = pgTable(
  'chat_thread_reads',
  {
    threadId: uuid('thread_id')
      .notNull()
      .references(() => chatThreads.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.threadId, table.userId] })]
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => chatThreads.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    profileCardSnapshot: jsonb('profile_card_snapshot').$type<ProfileCardSnapshot | null>(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('chat_messages_thread_sent_idx').on(table.threadId, table.sentAt)]
);

export const applications = pgTable(
  'applications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobListings.id, { onDelete: 'cascade' }),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    applicantId: uuid('applicant_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    selectedShiftIds: uuid('selected_shift_ids').array().notNull(),
    selectedShiftLabels: text('selected_shift_labels').array().notNull(),
    applicantName: text('applicant_name').notNull(),
    university: text('university').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    introNote: text('intro_note').notNull().default(''),
    attachmentPath: text('attachment_path'),
    attachmentName: text('attachment_name'),
    confirmedTerms: boolean('confirmed_terms').notNull(),
    status: applicationStatusEnum('status').notNull().default('submitted'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('applications_job_applicant_uidx').on(table.jobId, table.applicantId),
    index('applications_applicant_submitted_idx').on(table.applicantId, table.submittedAt),
  ]
);

export const scamReports = pgTable(
  'scam_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobListings.id, { onDelete: 'cascade' }),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    reasons: text('reasons').array().notNull(),
    details: text('details').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('scam_reports_company_id_idx').on(table.companyId)]
);

export type AnchorZoneRow = typeof anchorZones.$inferSelect;
export type ProfileRow = typeof profiles.$inferSelect;
export type StudentBusyBlockRow = typeof studentBusyBlocks.$inferSelect;
export type CompanyRow = typeof companies.$inferSelect;
export type CompanyPhotoRow = typeof companyPhotos.$inferSelect;
export type JobListingRow = typeof jobListings.$inferSelect;
export type JobShiftRow = typeof jobShifts.$inferSelect;
export type JobEditHistoryRow = typeof jobEditHistory.$inferSelect;
export type CommunityPostRow = typeof communityPosts.$inferSelect;
export type PostHelpfulVoteRow = typeof postHelpfulVotes.$inferSelect;
export type PostCommentRow = typeof postComments.$inferSelect;
export type ChatThreadRow = typeof chatThreads.$inferSelect;
export type ChatThreadReadRow = typeof chatThreadReads.$inferSelect;
export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type ApplicationRow = typeof applications.$inferSelect;
export type ScamReportRow = typeof scamReports.$inferSelect;
