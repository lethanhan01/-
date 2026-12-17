# Fix SSR Compound Component Error, DB Statement Timeout & OpenMapVN Missing Sprite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` (or `superpowers:subagent-driven-development`) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the Next.js 16 SSR `Element type is invalid` error in `loading.tsx`, eliminate duplicate/heavy DB queries and tune `postgres.js` pooling to prevent `57014` statement timeouts and slow `/` loads, sanitize error output in `error.tsx`, and silence the OpenMapVN `styleimagemissing` (`road_6`) browser warning.

**Architecture:** Fix `src/app/(app)/loading.tsx` to use Mantine v9's top-level `GridCol` export (keeping it a zero-JS Server Component) and enforce the rule statically in `scripts/check-ui-rules.mjs`. Deduplicate per-request auth/profile reads through `React.cache` (`requireOnboardedUser` -> `getCurrentProfile`), pass `profile.anchorZoneId` to `getFilteredJobsForUser`, replace `AppGroupLayout`'s 6-query `getThreadsForUser` call with a 1-query SQL aggregate `getUnreadMessagesCount`, tune `postgres.js` pool timeouts for Supabase Supavisor, sanitize raw SQL/internal error strings in `src/app/error.tsx`, and register a `styleimagemissing` placeholder image handler in `JobOpenMap`.

**Tech Stack:** Next.js 16.5 (App Router, Turbopack), React 19, `@mantine/core` 9.8, Drizzle ORM 0.45, `postgres` (`postgres.js` 3.4), `@openmapvn/openmapvn-gl`, Vitest 5, `@testing-library/react`.

## Global Constraints

- Follow [AGENTS.md](../../../AGENTS.md) Section 2 (strict `'server-only'` boundary, defense-in-depth auth via `getUser()`, offline `yarn build` without `.env.local`) and Section 4 (strict Mantine-first UI, semantic colors only, no raw HTML, no inline `style={{}}`).
- Follow `superpowers:test-driven-development`: write failing test first, observe failure, implement minimal fix, verify pass.
- Import `{ render, screen, userEvent }` from `@test-utils` in component tests.
- Never disable `fetch_types` in `postgres.js` (required for PostgreSQL `weekday[]` enum arrays in `job_shifts.days`).
- Verification before completion requires fresh passing output from `yarn test` (`typecheck`, `lint`, `stylelint`, `ui:lint`, `vitest`, `build`) and `yarn format:check`.

## Review Focus

1. **RSC compound components in future files**: Any Server Component (without `'use client'`) importing `@mantine/*` and rendering `<X.Y>` breaks SSR under Next.js 16 Turbopack; pinned by `scripts/check-ui-rules.mjs` static rule + `loading.test.tsx`.
2. **Stale pooled connections behind Supabase Supavisor**: `idle_timeout: 0` leaves half-open sockets that hang until Postgres `57014` timeout; pinned by `src/server/db/index.test.ts` verifying pool options (`prepare: false`, `max`, `idle_timeout`, `connect_timeout`, `max_lifetime`).
3. **Malformed/unauthenticated IDs in `getUnreadMessagesCount` & `getFilteredJobsForUser`**: Invalid UUID must return `0` / skip `profiles` lookup without touching Postgres; pinned in `src/server/dal/dal.test.ts`.
4. **Raw SQL / Drizzle query text leaking into UI**: `src/app/error.tsx` must never render raw `Failed query: ...` / `PostgresError` messages to users while still rendering the retry and home actions; pinned in `src/app/error.test.tsx`.
5. **Duplicate `styleimagemissing` events or cleanup leaks on unmount**: `JobOpenMap` must check `!map.hasImage(id)` before calling `map.addImage(...)`, ignore empty IDs, and unregister `styleimagemissing` in `cleanup()`; pinned in `src/components/Map/JobOpenMap.test.tsx`.

---

### Task 1: Fix RSC `Grid.Col` in `loading.tsx` and Add Static RSC Lint Guard

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/app/(app)/loading.tsx`
- Create: `src/app/(app)/loading.test.tsx`
- Modify: `scripts/check-ui-rules.mjs`

**Interfaces:**
- Produces: Server-safe `AppGroupLoading` default export using `GridCol` from `@mantine/core`, and static lint rule `no-rsc-compound-component` in `scripts/check-ui-rules.mjs`.

- [x] **Step 1: Write the failing test in `src/app/(app)/loading.test.tsx`**

Test that:
1. `AppGroupLoading` renders cleanly via `@test-utils` `render`.
2. Source of `src/app/(app)/loading.tsx` does not contain dot-notation Mantine JSX tags (`<Grid.Col`) when lacking `'use client'`.

- [x] **Step 2: Run test to verify it fails**

Run: `yarn vitest src/app/(app)/loading.test.tsx`
Expected: FAIL because `src/app/(app)/loading.tsx` currently contains `<Grid.Col>` without `'use client'`.

- [x] **Step 3: Implement fix in `src/app/(app)/loading.tsx` and static rule in `scripts/check-ui-rules.mjs`**

1. In `src/app/(app)/loading.tsx`: import `GridCol` alongside `Container, Grid, Skeleton, Stack` from `@mantine/core` and replace `<Grid.Col ...>...</Grid.Col>` with `<GridCol ...>...</GridCol>`.
2. In `scripts/check-ui-rules.mjs`: inside `checkTsFile` for `.tsx` files without a leading `'use client'` / `"use client"` directive that import from `@mantine/`, detect `/<([A-Z][A-Za-z0-9]*\.[A-Z][A-Za-z0-9]*)\b/g` and report `[no-rsc-compound-component]`.

- [x] **Step 4: Run test and `yarn ui:lint` to verify pass**

Run: `yarn vitest src/app/(app)/loading.test.tsx && yarn ui:lint`
Expected: PASS.

---

### Task 2: Tune `postgres.js` Connection Pool Options in `src/server/db/index.ts`

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/server/db/index.ts`
- Create: `src/server/db/index.test.ts`

**Interfaces:**
- Produces: `POSTGRES_CLIENT_OPTIONS` constant exported from `src/server/db/index.ts` and passed to `postgres(databaseUrl, POSTGRES_CLIENT_OPTIONS)` with:
  - `prepare: false`
  - `max: 5`
  - `idle_timeout: 20`
  - `connect_timeout: 10`
  - `max_lifetime: 900`

- [x] **Step 1: Write the failing test in `src/server/db/index.test.ts`**

Mock `'server-only'`, `postgres`, `drizzle-orm/postgres-js`, and `@/lib/env`. Assert `getSqlClient()` invokes `postgres(url, expect.objectContaining({ prepare: false, max: 5, idle_timeout: 20, connect_timeout: 10, max_lifetime: 900 }))` and caches the client across repeated calls.

- [x] **Step 2: Run test to verify it fails**

Run: `yarn vitest src/server/db/index.test.ts`
Expected: FAIL because `postgres(...)` is currently only called with `{ prepare: false }`.

- [x] **Step 3: Update `src/server/db/index.ts`**

Export `POSTGRES_CLIENT_OPTIONS` with the tuned Supabase Transaction Pooler values and pass it to `postgres(databaseUrl, POSTGRES_CLIENT_OPTIONS)`.

- [x] **Step 4: Run test to verify pass**

Run: `yarn vitest src/server/db/index.test.ts`
Expected: PASS.

---

### Task 3: Deduplicate Auth/Profile & Jobs Queries and Add Lightweight `getUnreadMessagesCount`

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/server/dal/auth.ts`
- Modify: `src/server/dal/messages.ts`
- Modify: `src/server/dal/jobs.ts`
- Modify: `src/app/(app)/layout.tsx`
- Modify: `src/app/(app)/page.tsx`
- Modify: `src/server/dal/dal.test.ts`

**Interfaces:**
- Consumes: `getCurrentProfile()` in `src/server/dal/auth.ts`, `getDb()` from `src/server/db`.
- Produces:
  - `requireOnboardedUser(opts?: { mode?: 'redirect' | 'throw' }): Promise<{ user: SessionAuthUser; profile: StudentProfile }>` — internally delegates to `getCurrentProfile()` so concurrent layout + page calls share the React request cache.
  - `getUnreadMessagesCount(userId: string): Promise<number>` — single SQL aggregate query in `src/server/dal/messages.ts` returning unread peer message count (`0` without hitting DB on invalid UUID).
  - `getFilteredJobsForUser(userId: string, filter?: JobsFilterInput)` — skips querying `profiles` when `filter?.zoneId` is already provided.

- [x] **Step 1: Write failing tests in `src/server/dal/dal.test.ts`**

Add tests verifying:
1. `requireOnboardedUser` handles unauthenticated users (`UnauthorizedError` in `throw` mode, `redirect('/login')` in `redirect` mode) and delegates cleanly through `getCurrentProfile`.
2. `getUnreadMessagesCount` returns `0` without calling `getDb()` for malformed UUIDs, and executes a single aggregate query returning the unread count for valid UUIDs.
3. `getFilteredJobsForUser` does NOT query `profiles` when `filter.zoneId` is already supplied.

- [x] **Step 2: Run test to verify failures**

Run: `yarn vitest src/server/dal/dal.test.ts`
Expected: FAIL (`getUnreadMessagesCount` not exported, `profiles` still queried when `zoneId` provided).

- [x] **Step 3: Implement DAL and App Router optimizations**

1. `src/server/dal/auth.ts`: update `requireOnboardedUser` to call `getCurrentProfile()` (handling `!current` identically to `requireAuth`: throw `UnauthorizedError` or `redirect('/login')`).
2. `src/server/dal/messages.ts`: add `getUnreadMessagesCount(userId: string): Promise<number>` using a single Drizzle `count(*)::int` query joining `chatMessages`, `chatThreads`, and left-joining `chatThreadReads` (matching `participantAId = userId OR participantBId = userId`, `senderId != userId`, and `lastReadAt IS NULL OR sentAt > lastReadAt`).
3. `src/server/dal/jobs.ts`: skip `profiles` query in `getFilteredJobsForUser` whenever `filter?.zoneId` is provided.
4. `src/app/(app)/layout.tsx`: replace `getThreadsForUser(user.id)` with `getUnreadMessagesCount(user.id)`.
5. `src/app/(app)/page.tsx`: destructure `{ user, profile }` from `requireOnboardedUser` and pass `zoneId: profile.anchorZoneId` into `getFilteredJobsForUser(user.id, { radiusKm: 10, zoneId: profile.anchorZoneId })`.

- [x] **Step 4: Run DAL tests to verify pass**

Run: `yarn vitest src/server/dal/dal.test.ts`
Expected: PASS.

---

### Task 4: Sanitize Error Message Display in `src/app/error.tsx`

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/app/error.tsx`
- Create: `src/app/error.test.tsx`

**Interfaces:**
- Produces: `GlobalError` component that never renders raw SQL (`Failed query:`), PostgreSQL internals, or stack/connection strings; renders a safe Vietnamese fallback message plus retry (`reset`) and home navigation buttons.

- [x] **Step 1: Write failing test in `src/app/error.test.tsx`**

Render `GlobalError` with `new Error('Failed query: select "id" from "profiles" where "profiles"."id" = $1')` and assert the raw SQL string is NOT rendered in the document, while the friendly Vietnamese fallback message and `Thử lại` button work and call `reset`.

- [x] **Step 2: Run test to verify it fails**

Run: `yarn vitest src/app/error.test.tsx`
Expected: FAIL because `src/app/error.tsx` currently renders `{error.message}` verbatim.

- [x] **Step 3: Update `src/app/error.tsx`**

Replace raw `{error.message}` display with a sanitized helper `resolveUserFriendlyErrorMessage(error: Error)` that always returns a clean Vietnamese message for internal/database/network/unknown errors (and never leaks SQL, params, or stack details).

- [x] **Step 4: Run test to verify pass**

Run: `yarn vitest src/app/error.test.tsx`
Expected: PASS.

---

### Task 5: Handle `styleimagemissing` (`road_6`) in `JobOpenMap.tsx`

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/components/Map/JobOpenMap.tsx`
- Modify: `src/components/Map/JobOpenMap.test.tsx`

**Interfaces:**
- Produces: `styleimagemissing` event handler inside `initOpenMapInstance` that adds a 1x1 transparent RGBA placeholder (`{ width: 1, height: 1, data: new Uint8Array(4) }`) when `event.id` is non-empty and `!map.hasImage(event.id)`, and removes the listener via `map.off('styleimagemissing', ...)` on cleanup.

- [x] **Step 1: Write failing test in `src/components/Map/JobOpenMap.test.tsx`**

Extend `MockMap` with `hasImage` and `addImage` spies, emit `styleimagemissing` with `{ id: 'road_6' }` twice, assert `addImage` is called once for `'road_6'` with `{ width: 1, height: 1, data: Uint8Array(4) }`, ignore empty `id`, and assert `off('styleimagemissing', ...)` is called on unmount.

- [x] **Step 2: Run test to verify it fails**

Run: `yarn vitest src/components/Map/JobOpenMap.test.tsx`
Expected: FAIL because `JobOpenMap` does not register a `styleimagemissing` listener.

- [x] **Step 3: Implement `styleimagemissing` handler in `src/components/Map/JobOpenMap.tsx`**

Register `handleStyleImageMissing` inside `initOpenMapInstance`, guard `if (!id || map.hasImage(id)) return;`, call `map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) })`, and detach in `cleanup()`.

- [x] **Step 4: Run test to verify pass**

Run: `yarn vitest src/components/Map/JobOpenMap.test.tsx`
Expected: PASS.

---

### Task 6: Full Verification Pipeline

**Skills & Subagents:** `verification-before-completion` (parent agent, `inherit` tier).

- [x] **Step 1: Run formatting check & full verification**

Run: `yarn format:check && yarn test`
Expected: All checks (`prettier`, `tsc --noEmit`, `eslint`, `stylelint`, `ui:lint`, `vitest run`, `next build`) exit `0`.
