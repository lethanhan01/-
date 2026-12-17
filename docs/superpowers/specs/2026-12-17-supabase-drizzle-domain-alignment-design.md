# Design Specification: Supabase, Drizzle & Domain Alignment

- **Date**: 2026-12-17
- **Status**: Approved (Updated after `/grill-me` refinement)
- **Scope**: Database integrity hardening (Drizzle + Supabase migration `0002`), seed data counter reconciliation, and Domain Types / Zod schema alignment.

---

## 1. Audit Summary & Intent

Direct introspection of the live Supabase PostgreSQL database (via `.env`) against [src/server/db/schema.ts](../../../src/server/db/schema.ts) confirmed **zero structural schema drift**:

- All 5 PostgreSQL enums (`application_status`, `job_status`, `post_type`, `shift_period`, `weekday`) match 100%.
- All 16 `public` tables, columns, data types, nullability, defaults, 16 primary keys, 27 foreign keys, 1 unique constraint, 2 check constraints, and 10 indexes match 100%.
- Both migrations (`0000_init`, `0001_enable_rls`) are applied in `drizzle.__drizzle_migrations`, RLS is enabled on all 16 tables with 0 PostgREST policies, and Storage buckets (`application-cvs`, `evidence-images`) match application constants.

However, cross-layer inspection uncovered three concrete defects and hardening gaps:

1. **Counter Data Drift (Runtime Bug)**:
   - All 8 seeded `community_posts` have `helpful_count` between 9 and 51 while `post_helpful_votes` has 0 rows. Clicking "Helpful" runs `COUNT(*)` in [src/server/actions/community.ts](../../../src/server/actions/community.ts), dropping a post's count from e.g. `51` to `1`.
   - 13 of 17 seeded `companies` have `review_count` between 9 and 21 with 0 matching `review` posts in `community_posts`. Submitting the first real review invokes `recomputeCompanyTrustScore` in [src/server/dal/community.ts](../../../src/server/dal/community.ts), dropping `review_count` to `1`.
2. **Missing DB Integrity Constraints & FK Indexes**:
   - `applications` lacks a DB-level `UNIQUE (job_id, applicant_id)` constraint (duplicate check currently exists only in application code).
   - `job_shifts.days` is `text[]` instead of `weekday[]`, and both `job_shifts` (`start_hour`/`end_hour`) and `community_posts` (5 `rating_*` columns) lack `CHECK` constraints.
   - Frequent FK join/filter columns (`company_photos.company_id`, `job_shifts.job_id`, `job_edit_history.job_id`, `post_comments.post_id`, `applications.applicant_id`, `scam_reports.company_id`) lack supporting indexes.
3. **Domain Types & Zod Schema Drift**:
   - `CommunityPost.interviewedOnly` is optional in [src/domain/types.ts](../../../src/domain/types.ts) despite being `NOT NULL DEFAULT false` in DB and always populated in DAL.
   - `CriteriaRatings.benefits` and `CriteriaRatings.jobQuality` are optional in [src/domain/types.ts](../../../src/domain/types.ts) despite being required by `criteriaRatingsSchema` and the composer UI.
   - `updateProfileSchema` in [src/domain/schemas.ts](../../../src/domain/schemas.ts) exposes `scheduleSetupCompleted`, which `updateProfileAction` intentionally ignores.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Guarantee single source of truth for `community_posts.helpful_count` (derived from `post_helpful_votes`) and `companies.review_count` / `trust_score` (derived from `community_posts` where `type = 'review'`).
- Enforce domain invariants at the PostgreSQL layer via Drizzle migration `0002` (unique application per job/applicant, `weekday[]` enum array, hour/rating `CHECK` constraints, and FK indexes).
- Align TypeScript Domain types and Zod schemas strictly with Drizzle schema and Server Action behavior.
- Apply migration `0002` and idempotent seed reconciliation to the live Supabase database and verify 0 schema drift and 0 counter drift.

### Non-Goals
- Adding a foreign key from `profiles.id` to `auth.users(id)` (9 seeded persona profiles intentionally exist without Supabase Auth accounts).
- Exposing `job_listings.created_by` on client DTOs (`RawJobListing` / `CanonicalJob`); it remains server-internal.
- Changing RLS posture (all 16 tables remain RLS-enabled with 0 PostgREST policies) or Storage bucket policies.
- Altering UI visual layout or adding new user-facing features.

### Anti-Goals
- Wiping or resetting real user-created rows on the live Supabase database during migration or re-seeding.
- Leaving `drizzle-kit generate` output unverified when casting `text[]` to `weekday[]` (which fails in Postgres without an explicit `USING` clause).

---

## 3. Approaches Considered

| Dimension | Option A: No DB Migration (App/Seed Only) | Option B: Safe Migration (No Enum Array Cast) | Option C: Full Hardening + Enum Array + Single Source of Truth (Selected) |
| :--- | :--- | :--- | :--- |
| **Counter Drift** | Atomic `+1/-1` delta or seed sync | Single source of truth in seed + recount | Single source of truth in seed + strict recount |
| **DB Constraints** | Keep checks in JS only | `UNIQUE` + `CHECK` + FK indexes, keep `days` as `text[]` | `UNIQUE` + `CHECK` + FK indexes + cast `job_shifts.days` to `weekday[]` |
| **Tradeoff** | Leaves race conditions and unindexed FKs unresolved | Leaves `job_shifts.days` untyped at DB level | Slightly more care on SQL `USING` cast, but closes every schema/domain/data gap cleanly in one migration |

**Decision**: **Option C** was selected during the design interview. Live data pre-checks confirmed all existing rows satisfy the new `UNIQUE`, `CHECK`, and `weekday[]` constraints.

---

## 4. Detailed Design

### 4.1 Drizzle Schema & Migration `0002`

Modify [src/server/db/schema.ts](../../../src/server/db/schema.ts) and generate migration `drizzle/0002_*.sql`:

1. **`job_shifts`**:
   - Change `days: text('days').array().$type<Weekday[]>().notNull()` to `days: weekdayEnum('days').array().notNull()`.
   - Add CHECK constraint `job_shifts_hour_range_check`:
     ```sql
     start_hour >= 0 AND end_hour <= 24 AND start_hour < end_hour
     ```
   - Add index `job_shifts_job_id_idx` on `(job_id)`.
   - **Migration SQL requirement**: Ensure the `ALTER COLUMN` statement uses an explicit cast so existing rows migrate safely:
     ```sql
     ALTER TABLE "job_shifts"
       ALTER COLUMN "days" SET DATA TYPE "public"."weekday"[]
       USING "days"::"public"."weekday"[];
     ```
2. **`community_posts`**:
   - Add CHECK constraint `community_posts_rating_range_check`:
     ```sql
     (rating_salary_transparency IS NULL OR (rating_salary_transparency >= 1 AND rating_salary_transparency <= 5))
     AND (rating_environment IS NULL OR (rating_environment >= 1 AND rating_environment <= 5))
     AND (rating_schedule_flexibility IS NULL OR (rating_schedule_flexibility >= 1 AND rating_schedule_flexibility <= 5))
     AND (rating_benefits IS NULL OR (rating_benefits >= 1 AND rating_benefits <= 5))
     AND (rating_job_quality IS NULL OR (rating_job_quality >= 1 AND rating_job_quality <= 5))
     ```
3. **`applications`**:
   - Add unique index `applications_job_applicant_uidx` on `(job_id, applicant_id)`.
   - Add index `applications_applicant_submitted_idx` on `(applicant_id, submitted_at)`.
4. **Additional FK Indexes**:
   - `company_photos_company_id_idx` on `company_photos(company_id)`.
   - `job_edit_history_job_id_idx` on `job_edit_history(job_id)`.
   - `post_comments_post_id_idx` on `post_comments(post_id)`.
   - `scam_reports_company_id_idx` on `scam_reports(company_id)`.

### 4.2 Server Action Concurrency Handling

In [src/server/actions/jobs.ts](../../../src/server/actions/jobs.ts) (`submitApplicationAction`):
- Keep the explicit pre-check for duplicate `(jobId, applicantId)` AND handle PostgreSQL unique-violation error code `23505` (on `applications_job_applicant_uidx`) to return the same domain `ForbiddenError('Bạn đã nộp hồ sơ cho công việc này trước đó.')` under concurrent requests.

### 4.3 Seed Data Single Source of Truth

In [src/server/db/seedDataFixtures.ts](../../../src/server/db/seedDataFixtures.ts) and [src/server/db/seed.ts](../../../src/server/db/seed.ts):

1. **`post_helpful_votes` & `community_posts.helpful_count`**:
   - Deterministically generate `postHelpfulVotes` rows for all seeded posts using **only the 9 persona profiles** (`peer-bao`..`peer-vy`), strictly excluding each post's author and the 2 demo login accounts (`student-minhanh`, `student-hoangnam`) so demo logins begin with `helpfulByMe = false` and each post receives 2–8 real votes.
   - Set each seeded post's `helpfulCount` strictly equal to the number of seeded votes for that post.
   - In `seed.ts`, after upserting `post_helpful_votes` (`onConflictDoNothing`), recompute `community_posts.helpful_count` from actual `COUNT(*)` in `post_helpful_votes` for seeded post IDs so any real user votes already in Supabase are preserved accurately.
2. **`companies.review_count` & `companies.trust_score`**:
   - Add **13 deterministic seeded review posts** (1 for each of the 13 companies that previously had 0 review posts), bringing seeded `communityPosts` from 8 to **21** (19 reviews, 1 question, 1 warning) so all 17/17 companies have `reviewCount >= 1` and `trustScore` calculated strictly from real review rows via `computePostOverallRating`.
   - Remove the stale `raw.reviewCount` fallback in `seedDataFixtures.ts` so `companies[i].reviewCount` is always derived from matching review posts.
   - In `seed.ts` (without importing `'server-only'` DAL files), reconcile `companies.review_count` and `companies.trust_score` from actual `community_posts` (`type = 'review'`) inside the seed transaction so any real reviews already on Supabase are counted rather than overwritten.

### 4.4 Domain Types, Zod Schemas & DAL Tightening

1. [src/domain/types.ts](../../../src/domain/types.ts):
   - Change `CommunityPost.interviewedOnly?: boolean` to `interviewedOnly: boolean`.
   - Change `CriteriaRatings.benefits?: number` and `CriteriaRatings.jobQuality?: number` to required `number`.
   - Keep `job_listings.created_by` omitted from `RawJobListing` / `CanonicalJob`.
2. [src/domain/schemas.ts](../../../src/domain/schemas.ts):
   - Remove `scheduleSetupCompleted` from `updateProfileSchema`.
3. [src/server/dal/community.ts](../../../src/server/dal/community.ts):
   - Update `extractCriteriaRatings` so all 5 rating columns must be non-null to construct `CriteriaRatings` (matching the tightened type).
4. [src/domain/jobLogic.ts](../../../src/domain/jobLogic.ts):
   - Align `computePostOverallRating` and `computeCompanyReviewStats` with required 5-field `CriteriaRatings` (cleanly handling finite numeric values).
5. **Tests**:
   - Update [src/domain/schemas.test.ts](../../../src/domain/schemas.test.ts), [src/server/db/seed.test.ts](../../../src/server/db/seed.test.ts), and any fixtures missing required `interviewedOnly` / 5-criteria fields.
   - Add unit tests verifying:
     - `buildSeedRecords` invariants: `post.helpfulCount === votes.filter(v => v.postId === post.id).length` and `company.reviewCount === reviewPosts.filter(p => p.companyId === company.id).length`.
     - `schema.ts` constraints, indexes, and `jobShifts.days` enum array type.
     - `submitApplicationAction` handling of DB `23505` unique violation.

---

## 5. Verification & Live Rollout Plan

1. **Local Quality Gate**: Run `yarn test` (`typecheck`, `lint`, `stylelint`, `ui:lint`, `vitest`, `build`) + `yarn format:check` and confirm all checks pass cleanly.
2. **Live Supabase Migration**: Run `yarn db:migrate` to apply `0002_*.sql` against Supabase (`DIRECT_URL`).
3. **Live Seed Reconciliation**: Run `yarn db:seed` to reconcile seeded `post_helpful_votes`, `helpful_count`, and `review_count` idempotently without affecting non-seed user rows.
4. **Post-Migration Verification**: Run a read-only introspection check against live Supabase verifying:
   - 0 structural differences between live Supabase and `src/server/db/schema.ts` (including `weekday[]`, new `UNIQUE`, `CHECK` constraints, and FK indexes).
   - 0 counter mismatches (`community_posts.helpful_count == COUNT(post_helpful_votes)` and `companies.review_count == COUNT(review posts)`).
   - RLS still enabled on all 16 tables with 0 PostgREST policies.

---

## 6. Builder Calls (Defaults Filled In)

- **Seed re-run safety**: In `seed.ts`, recompute `helpful_count` and `review_count` from actual DB rows after upserting seed records rather than blindly overwriting them with fixture constants, preserving any real user votes/reviews already in Supabase.
- **`submitApplicationAction` race handling**: Map PostgreSQL error `23505` from the new unique index to the existing user-facing duplicate-application error message.
