# Supabase, Drizzle & Domain Alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate cross-layer data counter drift, harden PostgreSQL constraints and FK indexes via Drizzle migration `0002`, tighten Domain/Zod/DAL types, and reconcile and verify the live Supabase database without data loss.

**Architecture:** All structural DB constraints (`weekday[]` enum array, `UNIQUE (job_id, applicant_id)`, `CHECK` bounds on shift hours and review ratings, and 6 FK indexes) are defined in `src/server/db/schema.ts` and deployed via a single Drizzle migration `0002`. Seed fixtures become a strict single source of truth (21 posts covering all 17 companies + deterministic persona-only `post_helpful_votes`), while `src/server/db/seed.ts` reconciles live counters in-transaction without importing `'server-only'` DAL modules so existing user-created rows on Supabase are preserved.

**Tech Stack:** Next.js 16 (App Router), TypeScript 5.8, Drizzle ORM `^0.45.4` & Drizzle Kit `^0.31.11`, PostgreSQL (Supabase), Zod `^3.24.4`, Vitest `^5.1.0`, Yarn 4.

**Spec:** [2026-12-17-supabase-drizzle-domain-alignment-design.md](../specs/2026-12-17-supabase-drizzle-domain-alignment-design.md)

## Global Constraints

- Offline build resilience: `yarn build` and `yarn vitest` MUST pass without `.env.local` or a live database connection.
- Strict server/client boundary: `src/server/db/seed.ts` is a standalone CLI script and MUST NOT import any `'server-only'` module (`src/server/dal/*`, `src/server/db/index.ts`, `src/server/supabase/*`).
- No FK from `profiles.id` to `auth.users(id)` (9 seeded persona profiles intentionally have no Supabase Auth accounts).
- Keep `job_listings.created_by` server-internal (do NOT expose on `RawJobListing` / `CanonicalJob`).
- Keep RLS enabled on all 16 `public` tables with zero PostgREST policies; do NOT alter Storage buckets.
- Never print, echo, or commit secrets (`.env*`, credentials, tokens). Never run destructive `DROP`/`TRUNCATE` against live Supabase.
- Never create git commits without explicit user approval.

## Review Focus

1. **Partially populated review ratings in DB rows:** If a `community_posts` row has non-null `rating_salary_transparency`, `rating_environment`, `rating_schedule_flexibility` but `null` `rating_benefits` or `rating_job_quality`, `extractCriteriaRatings` MUST return `undefined` rather than returning a partial `CriteriaRatings` object that breaks downstream averages. (Pinned in Task 1, `src/server/dal/dal.test.ts`.)
2. **PostgreSQL `text[]` to `weekday[]` cast without `USING`:** `drizzle-kit generate` may emit `ALTER TABLE "job_shifts" ALTER COLUMN "days" SET DATA TYPE "public"."weekday"[]` without a `USING` clause, which PostgreSQL rejects at migration time. The generated `0002_*.sql` file MUST include `USING "days"::"public"."weekday"[]`. (Pinned in Task 2, `src/server/db/seed.test.ts`.)
3. **Concurrent duplicate job application (`23505`):** Two simultaneous `submitApplicationAction` calls can pass the `SELECT` pre-check and hit `applications_job_applicant_uidx`; both direct `{ code: '23505' }` and Drizzle-wrapped `{ cause: { code: '23505' } }` errors MUST map to `{ ok: false, error: 'Bạn đã nộp hồ sơ cho công việc này trước đó.' }`. (Pinned in Task 3, `src/server/actions/actions.test.ts`.)
4. **Idempotent re-seed overwriting real user votes/reviews:** Re-running `yarn db:seed` against Supabase when real users have already voted on seeded posts or posted reviews on seeded companies MUST reconcile `helpful_count`, `review_count`, and `trust_score` from actual DB rows inside the seed transaction rather than resetting to fixture counts. (Pinned in Task 4, `src/server/db/seed.test.ts`.)
5. **Accidental `'server-only'` import in CLI seed script:** Importing `recomputeCompanyTrustScore` from `src/server/dal/community.ts` inside `src/server/db/seed.ts` breaks `yarn db:seed` under `tsx`. `seed.ts` MUST stay free of `'server-only'` imports. (Pinned in Task 4, `src/server/db/seed.test.ts`.)

## File Structure Map

| File | Responsibility in This Plan |
| :--- | :--- |
| `src/domain/types.ts` | Tighten `CommunityPost.interviewedOnly` and `CriteriaRatings` (`benefits`, `jobQuality`) to required fields |
| `src/domain/schemas.ts` | Remove ignored `scheduleSetupCompleted` field from `updateProfileSchema` |
| `src/domain/jobLogic.ts` | Align `computePostOverallRating` & `computeCompanyRatingStats` with required 5-field `CriteriaRatings` |
| `src/server/dal/community.ts` | Require all 5 rating columns non-null in `extractCriteriaRatings` |
| `src/server/db/schema.ts` | Cast `jobShifts.days` to `weekdayEnum`, add `UNIQUE`, `CHECK` constraints, and 6 FK indexes |
| `drizzle/0002_harden_schema_constraints_and_indexes.sql` + `drizzle/meta/*` | Generated Drizzle migration with explicit `USING "days"::"public"."weekday"[]` cast |
| `src/server/actions/jobs.ts` | Catch Postgres `23505` unique violation in `submitApplicationAction` |
| `src/server/db/seedDataFixtures.ts` | Add 13 review posts (total 21 posts covering 17/17 companies), derive `reviewCount`/`trustScore` strictly from reviews, generate persona-only `postHelpfulVotes` (2–8 votes/post) and derive `helpfulCount` |
| `src/server/db/seed.ts` | Reconcile `community_posts.helpful_count` and `companies.review_count`/`trust_score` from live DB rows inside the seed transaction without importing `'server-only'` |
| `src/domain/schemas.test.ts`, `src/domain/jobLogic.test.ts`, `src/server/dal/dal.test.ts`, `src/server/actions/actions.test.ts`, `src/server/db/seed.test.ts`, `src/features/**/*.test.tsx` | Update fixtures and add TDD assertions pinning every spec requirement and Review Focus item |

---

### Task 1: Tighten Domain Types, Zod Schemas & DAL Rating Extraction

**Skills & Subagents:**
- Skills: `test-driven-development`
- Subagent tier: `inherit` (touches domain types, DAL, and 7 test files)

**Files:**
- Modify: `src/domain/types.ts:141-175`
- Modify: `src/domain/schemas.ts:31-41`
- Modify: `src/domain/jobLogic.ts:252-304`
- Modify: `src/server/dal/community.ts:88-113`
- Test: `src/domain/schemas.test.ts`, `src/domain/jobLogic.test.ts`, `src/server/dal/dal.test.ts`, `src/features/community/CommunityFeedView.test.tsx`, `src/features/jobs/JobsFlows.test.tsx`, `src/features/messages/MessagesView.test.tsx`, `src/features/profile/ProfileScheduleView.test.tsx`

**Interfaces:**
- Consumes: `CommunityPostRow` from `src/server/db/schema.ts`
- Produces:
  - `CriteriaRatings`: `{ salaryTransparency: number; environment: number; scheduleFlexibility: number; benefits: number; jobQuality: number }` (all 5 required)
  - `CommunityPost.interviewedOnly: boolean` (required)
  - `updateProfileSchema`: strips `scheduleSetupCompleted` alongside `email`

- [ ] **Step 1: Write failing tests for `updateProfileSchema` and partial-null `extractCriteriaRatings`**

In `src/domain/schemas.test.ts` (around lines 77-98), update the `updateProfileSchema` test to assert that `scheduleSetupCompleted` is stripped (not present on `parsed.data`):

```ts
expect('email' in parsed.data).toBe(false);
expect('scheduleSetupCompleted' in parsed.data).toBe(false);
```

In `src/server/dal/dal.test.ts`, add a test in the `getCommunityFeed` / community posts suite verifying Review Focus #1: when a review row has `ratingBenefits: null` or `ratingJobQuality: null`, the hydrated `CommunityPost` has `criteriaRatings === undefined` (does not return a partial `CriteriaRatings` object).

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `yarn vitest src/domain/schemas.test.ts src/server/dal/dal.test.ts`
Expected: FAIL (`scheduleSetupCompleted` is still present in `parsed.data`, and `extractCriteriaRatings` still returns a 3-field `criteriaRatings` object when `ratingBenefits` is `null`).

- [ ] **Step 3: Tighten `CriteriaRatings`, `CommunityPost`, `updateProfileSchema`, and `extractCriteriaRatings`**

1. In `src/domain/types.ts`:
   - Set `benefits: number;` and `jobQuality: number;` (remove `?`) on `CriteriaRatings`.
   - Set `interviewedOnly: boolean;` (remove `?`) on `CommunityPost`.
2. In `src/domain/schemas.ts`:
   - Remove `scheduleSetupCompleted: z.boolean().optional(),` from `updateProfileSchema`.
3. In `src/server/dal/community.ts`:
   - In `extractCriteriaRatings`, require all 5 fields non-null (`row.ratingSalaryTransparency === null || row.ratingEnvironment === null || row.ratingScheduleFlexibility === null || row.ratingBenefits === null || row.ratingJobQuality === null`) before returning `{ salaryTransparency, environment, scheduleFlexibility, benefits, jobQuality }`.
4. In `src/domain/jobLogic.ts`:
   - Verify `computePostOverallRating(ratings: CriteriaRatings): number` and `computeCompanyRatingStats` compile cleanly with all 5 required keys (keep `typeof v === 'number' && v > 0` defensive filter for zero-initialized UI states).
5. Update `CommunityPost` test fixtures missing `interviewedOnly: false` across:
   - `src/domain/jobLogic.test.ts`
   - `src/features/community/CommunityFeedView.test.tsx`
   - `src/features/jobs/JobsFlows.test.tsx`
   - `src/features/messages/MessagesView.test.tsx`
   - `src/features/profile/ProfileScheduleView.test.tsx`

- [ ] **Step 4: Run typecheck and tests to verify Task 1 passes**

Run: `yarn typecheck && yarn vitest src/domain/schemas.test.ts src/domain/jobLogic.test.ts src/server/dal/dal.test.ts src/features/`
Expected: PASS (0 TS errors, all targeted test suites pass).

---

### Task 2: Harden Drizzle Schema & Generate Verified Migration `0002`

**Skills & Subagents:**
- Skills: `test-driven-development`
- Subagent tier: `inherit` (schema definition, Drizzle CLI migration generation, SQL cast verification)

**Files:**
- Modify: `src/server/db/schema.ts:109-330`
- Create: `drizzle/0002_harden_schema_constraints_and_indexes.sql`
- Modify: `drizzle/meta/_journal.json` (auto-updated by `drizzle-kit generate`)
- Create: `drizzle/meta/0002_snapshot.json` (auto-generated by `drizzle-kit generate`)
- Test: `src/server/db/seed.test.ts`

**Interfaces:**
- Consumes: `weekdayEnum` from `src/server/db/schema.ts`
- Produces:
  - `jobShifts.days` typed as `weekdayEnum('days').array().notNull()` (PostgreSQL `weekday[]`)
  - CHECK `job_shifts_hour_range_check`: `start_hour >= 0 AND end_hour <= 24 AND start_hour < end_hour`
  - CHECK `community_posts_rating_range_check`: each of the 5 `rating_*` columns is `IS NULL OR (col >= 1 AND col <= 5)`
  - UNIQUE INDEX `applications_job_applicant_uidx` on `applications(job_id, applicant_id)`
  - INDEXes: `company_photos_company_id_idx`, `job_shifts_job_id_idx`, `job_edit_history_job_id_idx`, `post_comments_post_id_idx`, `applications_applicant_submitted_idx`, `scam_reports_company_id_idx`

- [ ] **Step 1: Write failing schema & migration SQL contract tests in `src/server/db/seed.test.ts`**

Add tests using `getTableConfig` from `drizzle-orm/pg-core` and reading `drizzle/0002_*.sql`:

```ts
it('enforces weekday[] enum array, CHECK constraints, unique application index, and FK indexes in schema.ts', () => {
  const shiftCfg = getTableConfig(schema.jobShifts);
  const daysCol = shiftCfg.columns.find((c) => c.name === 'days');
  expect(daysCol?.getSQLType()).toBe('weekday[]');
  expect(shiftCfg.checks.map((c) => c.name)).toContain('job_shifts_hour_range_check');
  expect(shiftCfg.indexes.map((i) => i.config.name)).toContain('job_shifts_job_id_idx');

  const postCfg = getTableConfig(schema.communityPosts);
  expect(postCfg.checks.map((c) => c.name)).toContain('community_posts_rating_range_check');

  const appCfg = getTableConfig(schema.applications);
  expect(appCfg.indexes.map((i) => i.config.name)).toEqual(
    expect.arrayContaining(['applications_job_applicant_uidx', 'applications_applicant_submitted_idx'])
  );

  expect(getTableConfig(schema.companyPhotos).indexes.map((i) => i.config.name)).toContain(
    'company_photos_company_id_idx'
  );
  expect(getTableConfig(schema.jobEditHistory).indexes.map((i) => i.config.name)).toContain(
    'job_edit_history_job_id_idx'
  );
  expect(getTableConfig(schema.postComments).indexes.map((i) => i.config.name)).toContain(
    'post_comments_post_id_idx'
  );
  expect(getTableConfig(schema.scamReports).indexes.map((i) => i.config.name)).toContain(
    'scam_reports_company_id_idx'
  );
});

it('casts job_shifts.days with an explicit USING weekday[] clause in migration 0002', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'drizzle',
    '0002_harden_schema_constraints_and_indexes.sql'
  );
  expect(fs.existsSync(migrationPath)).toBe(true);
  const sqlText = fs.readFileSync(migrationPath, 'utf8');
  expect(sqlText).toMatch(
    /ALTER\s+TABLE\s+"job_shifts"\s+ALTER\s+COLUMN\s+"days"\s+SET\s+DATA\s+TYPE\s+"?public"?\."?weekday"?\[\]\s+USING\s+"days"::"?public"?\."?weekday"?\[\]/i
  );
  expect(sqlText).toContain('applications_job_applicant_uidx');
  expect(sqlText).toContain('job_shifts_hour_range_check');
  expect(sqlText).toContain('community_posts_rating_range_check');
});
```

- [ ] **Step 2: Run `seed.test.ts` to verify the new tests fail**

Run: `yarn vitest src/server/db/seed.test.ts`
Expected: FAIL (`daysCol.getSQLType()` is `text[]`, missing constraints/indexes, and `0002_harden_schema_constraints_and_indexes.sql` does not exist).

- [ ] **Step 3: Update `src/server/db/schema.ts` with all constraints, enum array, and FK indexes**

In `src/server/db/schema.ts`:
- Remove unused `Weekday` type import if `weekdayEnum('days').array().notNull()` infers `Weekday[]` cleanly (verify with `yarn typecheck`).
- `companyPhotos`: add `(table) => [index('company_photos_company_id_idx').on(table.companyId)]`.
- `jobShifts`:
  - Replace `days: text('days').array().$type<Weekday[]>().notNull()` with `days: weekdayEnum('days').array().notNull()`.
  - Add `(table) => [check('job_shifts_hour_range_check', sql\`${table.startHour} >= 0 AND ${table.endHour} <= 24 AND ${table.startHour} < ${table.endHour}\`), index('job_shifts_job_id_idx').on(table.jobId)]`.
- `jobEditHistory`: add `(table) => [index('job_edit_history_job_id_idx').on(table.jobId)]`.
- `communityPosts`: add `check('community_posts_rating_range_check', sql\`(${table.ratingSalaryTransparency} IS NULL OR (${table.ratingSalaryTransparency} >= 1 AND ${table.ratingSalaryTransparency} <= 5)) AND (${table.ratingEnvironment} IS NULL OR (${table.ratingEnvironment} >= 1 AND ${table.ratingEnvironment} <= 5)) AND (${table.ratingScheduleFlexibility} IS NULL OR (${table.ratingScheduleFlexibility} >= 1 AND ${table.ratingScheduleFlexibility} <= 5)) AND (${table.ratingBenefits} IS NULL OR (${table.ratingBenefits} >= 1 AND ${table.ratingBenefits} <= 5)) AND (${table.ratingJobQuality} IS NULL OR (${table.ratingJobQuality} >= 1 AND ${table.ratingJobQuality} <= 5))\`)`.
- `postComments`: add `(table) => [index('post_comments_post_id_idx').on(table.postId)]`.
- `applications`: add `(table) => [uniqueIndex('applications_job_applicant_uidx').on(table.jobId, table.applicantId), index('applications_applicant_submitted_idx').on(table.applicantId, table.submittedAt)]`.
- `scamReports`: add `(table) => [index('scam_reports_company_id_idx').on(table.companyId)]`.

- [ ] **Step 4: Generate migration `0002` and ensure explicit `USING` cast**

Run: `yarn db:generate --name harden_schema_constraints_and_indexes`
Inspect `drizzle/0002_harden_schema_constraints_and_indexes.sql`:
- Verify the `ALTER TABLE "job_shifts" ALTER COLUMN "days"` statement contains `USING "days"::"public"."weekday"[]`. If Drizzle emitted `SET DATA TYPE weekday[]` without `USING`, update that single statement to:
  ```sql
  ALTER TABLE "job_shifts" ALTER COLUMN "days" SET DATA TYPE "public"."weekday"[] USING "days"::"public"."weekday"[];
  ```
- Confirm no unintended `DROP` or destructive statements were generated.

- [ ] **Step 5: Run `typecheck` and `seed.test.ts` to verify Task 2 passes**

Run: `yarn typecheck && yarn vitest src/server/db/seed.test.ts`
Expected: PASS.

---

### Task 3: Handle Concurrent Duplicate Applications (`23505`) in `submitApplicationAction`

**Skills & Subagents:**
- Skills: `test-driven-development`
- Subagent tier: `flash` (scoped 1-file action change + 1 unit test)

**Files:**
- Modify: `src/server/actions/jobs.ts:171-269`
- Test: `src/server/actions/actions.test.ts`

**Interfaces:**
- Consumes: `applications_job_applicant_uidx` constraint from Task 2
- Produces: `submitApplicationAction(input: unknown): Promise<ActionResult<{ applicationId: string }>>` returning `{ ok: false, error: 'Bạn đã nộp hồ sơ cho công việc này trước đó.' }` on PostgreSQL `23505` (both top-level `code` and nested `cause.code`)

- [ ] **Step 1: Write failing unit tests in `src/server/actions/actions.test.ts`**

Add two test cases for `submitApplicationAction` (Review Focus #3):
1. When `tx.insert(applications)` rejects with `{ code: '23505' }`, `submitApplicationAction` returns `{ ok: false, error: 'Bạn đã nộp hồ sơ cho công việc này trước đó.' }`.
2. When `tx.insert(applications)` rejects with Drizzle-wrapped `new Error('duplicate key', { cause: { code: '23505' } })`, `submitApplicationAction` also returns `{ ok: false, error: 'Bạn đã nộp hồ sơ cho công việc này trước đó.' }`.

- [ ] **Step 2: Run `actions.test.ts` to verify the new tests fail**

Run: `yarn vitest src/server/actions/actions.test.ts`
Expected: FAIL (currently falls through to generic `'Không thể nộp hồ sơ ứng tuyển. Vui lòng thử lại.'`).

- [ ] **Step 3: Add `isUniqueViolationError` handling around `tx.insert(applications)` in `src/server/actions/jobs.ts`**

Add a local `isUniqueViolationError(error: unknown): boolean` helper (matching `src/server/actions/messages.ts:18-24`) checking `err.code === '23505' || err.cause?.code === '23505'`. Wrap `tx.insert(applications)...returning(...)` in `try/catch`; if `isUniqueViolationError(error)` is true, throw `new ForbiddenError('Bạn đã nộp hồ sơ cho công việc này trước đó.')`, otherwise rethrow.

- [ ] **Step 4: Run `actions.test.ts` to verify Task 3 passes**

Run: `yarn vitest src/server/actions/actions.test.ts`
Expected: PASS.

---

### Task 4: Reconcile Seed Data Single Source of Truth (`seedDataFixtures.ts` & `seed.ts`)

**Skills & Subagents:**
- Skills: `test-driven-development`
- Subagent tier: `inherit` (13 new Hanoi-consistent review posts, deterministic persona vote generator, in-transaction DB reconciliation without `'server-only'`)

**Files:**
- Modify: `src/server/db/seedDataFixtures.ts`
- Modify: `src/server/db/seed.ts:220-310`
- Test: `src/server/db/seed.test.ts`

**Interfaces:**
- Consumes: `computePostOverallRating` from `src/domain/jobLogic.ts`; `SeedRecords` types in `src/server/db/seedDataFixtures.ts`
- Produces:
  - `buildSeedRecords(nowMs?: number): SeedRecords` with:
    - `communityPosts`: 21 posts (19 `review`, 1 `question`, 1 `warning`), covering all 17/17 companies (`reviewCount >= 1` for every company)
    - `postHelpfulVotes`: deterministic persona-only votes (2–8 votes/post; zero demo-account votes; zero self-votes)
    - `communityPosts[i].helpfulCount === votesForPost.length`
    - `companies[i].reviewCount === reviewPostsForCompany.length` and `companies[i].trustScore === rounded avg(computePostOverallRating)`
  - `reconcileSeededCounters(tx, seededPostIds, seededCompanyIds)` (exported helper in `src/server/db/seed.ts`, no `'server-only'` imports) reconciling live DB `helpful_count`, `review_count`, and `trust_score` from actual DB rows after upserts

- [ ] **Step 1: Write failing seed & reconciliation tests in `src/server/db/seed.test.ts`**

Update and add assertions in `src/server/db/seed.test.ts`:
1. Update `expect(seed.communityPosts).toHaveLength(21)` (was `8`), with 19 `review`, 1 `question`, 1 `warning`.
2. Assert every company in `seed.companies` (all 17) has `company.reviewCount >= 1`, `company.reviewCount === matchingReviewPosts.length`, and `company.trustScore === expectedRoundedAvg`.
3. Assert `comp-anhduong` (`Cơ sở Sự kiện & Đóng gói Ánh Dương`) still has `trustScore < 3.5` (preserves its `danger` TrustBadge status).
4. Assert `seed.postHelpfulVotes` is non-empty, has unique `(postId, userId)` pairs, contains zero `demoAuthAccounts` user IDs, contains zero author self-votes (`vote.userId !== post.authorId`), and for every post in `seed.communityPosts`, `post.helpfulCount === votesForPost.length` with `2 <= post.helpfulCount <= 8`.
5. Assert every `jobShift` satisfies `0 <= startHour && endHour <= 24 && startHour < endHour` and every day in `shift.days` is in `schema.weekdayEnum.enumValues`.
6. Assert every `communityPost` rating column is `null` or integer `1..5`, and every `type === 'review'` post has all 5 ratings non-null.
7. Assert `src/server/db/seed.ts` source does NOT import `'server-only'` or `'@/server/dal/'` (Review Focus #5).
8. Add a unit test verifying `reconcileSeededCounters` executes live-DB SQL updates for `helpful_count` (from `post_helpful_votes`) and `review_count`/`trust_score` (from `community_posts` where `type = 'review'`) using a mocked transaction object (Review Focus #4).

- [ ] **Step 2: Run `seed.test.ts` to verify the new tests fail**

Run: `yarn vitest src/server/db/seed.test.ts`
Expected: FAIL (8 posts instead of 21, `postHelpfulVotes` empty, 13 companies have `reviewCount` mismatching `communityPosts`, `reconcileSeededCounters` not exported).

- [ ] **Step 3: Update `src/server/db/seedDataFixtures.ts`**

1. Remove unused `reviewCount` field from `RawCompanySeed` (or ignore it) and set:
   ```ts
   const syncedReviewCount = hasReviews ? ratings.length : 0;
   ```
   (so `reviewCount` is never fabricated from a hardcoded constant).
2. Append 13 deterministic `review` entries to `RAW_POSTS` (1 per previously unreviewed company, using persona `authorKey`s from `peer-bao`..`peer-vy`, Hanoi-consistent copy matching each company's real address/district, and realistic 5-criteria ratings matching each company's profile):
   - `post-review-circlek` (`comp-circlek`, `peer-vy`, ratings `4,5,4,4,5` -> avg `4.4`)
   - `post-review-maytea` (`comp-maytea`, `peer-duyen`, ratings `4,4,4,4,4` -> avg `4.0`)
   - `post-review-anhduong` (`comp-anhduong`, `peer-huy`, `verifiedWorker: false`, `interviewedOnly: true`, ratings `1,2,2,2,3` -> avg `2.0`, warning-consistent)
   - `post-review-dacoffee` (`comp-hust-dacoffee`, `peer-bao`, ratings `5,5,4,4,5` -> avg `4.6`)
   - `post-review-brewlab` (`comp-hust-brewlab`, `peer-nam`, ratings `4,5,4,4,4` -> avg `4.2`)
   - `post-review-circlek-lenghi` (`comp-hust-circlek-lenghi`, `peer-tuan`, ratings `5,4,4,4,5` -> avg `4.4`)
   - `post-review-comtam` (`comp-hust-comtam`, `peer-khoi`, ratings `4,4,4,4,4` -> avg `4.0`)
   - `post-review-winmart-bachmai` (`comp-hust-winmart-bachmai`, `peer-vy`, ratings `4,4,5,4,4` -> avg `4.2`)
   - `post-review-bakery-giaiphong` (`comp-hust-bakery-giaiphong`, `peer-ngan`, ratings `5,5,4,4,5` -> avg `4.6`)
   - `post-review-english-daicoviet` (`comp-hust-english-dai-co-viet`, `peer-linh`, ratings `5,5,5,4,5` -> avg `4.8`)
   - `post-review-tea-taquangbuu` (`comp-hust-tea-taquangbuu`, `peer-duyen`, ratings `4,4,4,4,4` -> avg `4.0`)
   - `post-review-book-lenghi` (`comp-hust-book-lenghi`, `peer-ngan`, ratings `5,5,4,4,5` -> avg `4.6`)
   - `post-review-cinema-xadan` (`comp-hust-cinema-xadan`, `peer-khoi`, ratings `4,5,4,4,4` -> avg `4.2`)
3. Generate deterministic `postHelpfulVotes`:
   - Define `PERSONA_KEYS = ['peer-bao', 'peer-huy', 'peer-ngan', 'peer-tuan', 'peer-linh', 'peer-nam', 'peer-duyen', 'peer-khoi', 'peer-vy'] as const`.
   - For each `raw` post in `RAW_POSTS` (index `idx`):
     - Filter `eligible = PERSONA_KEYS.filter((k) => k !== raw.authorKey)` (always 8 or 9 candidates, zero demo accounts, zero self-votes).
     - Deterministically choose `voteCount = 2 + ((idx * 3 + raw.key.length) % Math.min(7, eligible.length - 1))` (guaranteed in `[2..8]`).
     - Rotate `eligible` deterministically by `idx` and take the first `voteCount` voters to create `SeedPostHelpfulVote` entries with deterministic `createdAt` after the post's `createdAt`.
   - Derive `communityPosts[i].helpfulCount` strictly from `voteCountByPostId.get(post.id) ?? 0` (remove hardcoded `raw.helpfulCount` usage).

- [ ] **Step 4: Update `src/server/db/seed.ts` with in-transaction `reconcileSeededCounters`**

1. Export `async function reconcileSeededCounters(tx: Parameters<Parameters<CliDatabase['transaction']>[0]>[0], seededPostIds: string[], seededCompanyIds: string[]): Promise<void>` in `src/server/db/seed.ts` (using only `drizzle-orm` + `./schema`, zero `'server-only'` imports):
   - When `seededPostIds.length > 0`, update `community_posts.helpful_count` for `id IN seededPostIds` from `(SELECT count(*)::int FROM post_helpful_votes v WHERE v.post_id = community_posts.id)`.
   - When `seededCompanyIds.length > 0`, aggregate actual review rows (`type = 'review'` with all 5 rating columns non-null) per `company_id` from `community_posts` and update `companies.review_count` and `companies.trust_score` (rounded to 1 decimal, preserving `trust_score` if count is `0`) for each seeded company ID.
2. Call `await reconcileSeededCounters(tx, records.communityPosts.map((p) => p.id), records.companies.map((c) => c.id))` at the end of `db.transaction` in `seedDatabase`.

- [ ] **Step 5: Run `seed.test.ts` to verify Task 4 passes**

Run: `yarn vitest src/server/db/seed.test.ts`
Expected: PASS.

---

### Task 5: Full Local Quality Gate Verification

**Skills & Subagents:**
- Skills: `verification-before-completion`
- Subagent tier: `inherit` (parent agent runs full verification gate directly)

**Files:**
- Verify all modified files across `src/` and `drizzle/`

**Interfaces:**
- Consumes: Outputs of Tasks 1–4
- Produces: Clean local verification evidence gating live Supabase rollout

- [ ] **Step 1: Run formatting check and auto-format if needed**

Run: `yarn format:check`
If formatting issues are reported on modified files, run `yarn format:write` and re-run `yarn format:check`.
Expected: Exit code 0.

- [ ] **Step 2: Run full project quality gate**

Run: `yarn test` (`yarn typecheck && yarn lint && yarn stylelint && yarn ui:lint && yarn vitest && yarn build`)
Expected: Exit code 0, all tests passing, clean production `next build` without relying on live DB at build time.

---

### Task 6: Apply Migration `0002`, Re-Seed Live Supabase & Verify Post-Migration State

**Skills & Subagents:**
- Skills: `verification-before-completion`
- Subagent tier: `inherit` (parent agent runs live DB commands and read-only audit)

**Files:**
- Live Supabase DB (via `DIRECT_URL` in `.env`, never printed)
- Temporary verification script in conversation scratch directory (never committed to repo)

**Interfaces:**
- Consumes: Verified migration `drizzle/0002_harden_schema_constraints_and_indexes.sql`, updated `src/server/db/seed.ts`, and passing Task 5 gate
- Produces: Synchronized live Supabase DB + read-only verification report proving 0 schema drift and 0 counter drift

- [ ] **Step 1: Run pre-flight read-only integrity check against live Supabase**

Query live Supabase (read-only, no secrets printed) to confirm:
- 0 duplicate `(job_id, applicant_id)` pairs in `public.applications`.
- 0 `job_shifts` rows violating `start_hour >= 0 AND end_hour <= 24 AND start_hour < end_hour` or containing non-weekday strings in `days`.
- 0 `community_posts` rows with any `rating_*` outside `1..5`.
Expected: All violation counts = `0`. Stop immediately if any violation is non-zero.

- [ ] **Step 2: Apply Drizzle migration `0002` to live Supabase**

Run: `yarn db:migrate`
Expected: Exit code 0; `drizzle.__drizzle_migrations` now contains 3 applied migrations (`0000_init`, `0001_enable_rls`, `0002_harden_schema_constraints_and_indexes`).

- [ ] **Step 3: Run idempotent seed reconciliation on live Supabase**

Run: `yarn db:seed`
Expected: Exit code 0; 21 seeded posts, 17 companies reconciled, deterministic persona `post_helpful_votes` inserted, existing real user rows preserved.

- [ ] **Step 4: Run post-migration read-only verification against live Supabase**

Run read-only introspection & counter drift checks comparing live Supabase against `src/server/db/schema.ts`:
- 0 enum, table, column, type, nullability, default, FK, CHECK, UNIQUE, or index differences (`job_shifts.days` udt_name = `_weekday`; `applications_job_applicant_uidx`, `job_shifts_hour_range_check`, `community_posts_rating_range_check`, and all 6 FK indexes present).
- 0 `community_posts` rows where `helpful_count <> COUNT(post_helpful_votes)`.
- 0 `companies` rows where `review_count <> COUNT(community_posts WHERE type = 'review')`.
- All 17 seeded companies have `review_count >= 1`.
- RLS still enabled on all 16/16 `public` tables with 0 PostgREST policies.

Expected: All assertions pass with `0` drift.
