# Migrate to `pg`, Eliminate DB Timeout / UnhandledRejection & 1-RTT Performance Redesign Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` (recommended) or `superpowers:subagent-driven-development` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permanently eliminate `unhandledRejection: PostgresError 57014` on cold dev/serverless starts, eliminate the cascading `<ColorSchemeScript />` client-fallback error triggered by SSR 500s, and redesign the Auth + DAL + App Router loading pipeline across all 6 `(app)` routes to achieve single-RTT (~250 ms warm) data loading using `pg` (`drizzle-orm/node-postgres`) best practices.

**Architecture:** Replace `postgres` (`postgres.js`) with `pg` (`node-postgres`, `max: 10`) in both runtime ([`src/server/db/index.ts`](../../../src/server/db/index.ts)) and CLI ([`src/server/db/cliClient.ts`](../../../src/server/db/cliClient.ts)) so unnamed parameterized queries execute in 1 RTT over Supabase Supavisor Transaction Pooler (port `6543`) without `postgres.js`'s unguarded `fetchArrayTypes()` startup query. Add a selective `withDbRetry` helper for transient connection/timeout errors on idempotent reads only. Split session verification so SSR reads verify JWTs locally via `supabase.auth.getClaims()` (~1–2 ms) while mutations and API Route Handlers (`mode: 'throw'`) keep live `supabase.auth.getUser()` checks, skip Auth in `proxy.ts` for `/api/health`, parallelize `requireOnboardedUser` with read queries in `AppGroupLayout` and all 6 `(app)` routes, collapse `getFilteredJobsForUser` into a single `Promise.all` wave, and add targeted slim loaders for `/messages` and `/jobs/[jobId]/apply`.

**Tech Stack:** Next.js 16.5 (App Router, Turbopack), React 19.2, `@mantine/core` 9.8, Drizzle ORM 0.45 (`drizzle-orm/node-postgres`), `pg` + `@types/pg`, `@supabase/ssr` 0.12, `@supabase/supabase-js` 2.120, Vitest 5.

---

## Verified Root Cause Analysis & Architecture Comparison

### 1. Verified Root Causes (Measured on Live Supabase DB & `node_modules`)

| Issue | Verified Root Cause | Evidence |
|---|---|---|
| `unhandledRejection: Error [PostgresError]: canceling statement due to statement timeout` (`57014`) | `postgres.js` defaults to `fetch_types: true` and runs `fetchArrayTypes()` (`SELECT b.oid, b.typarray FROM pg_catalog.pg_type ...`) on every new TCP socket. `node_modules/postgres/src/connection.js:567` invokes `return fetchArrayTypes()` without `.catch()`. When cold-connect fails with `57014`, `errored(err)` (`connection.js:393-397`) rejects both `query` (`fetchArrayTypes` -> unhandled rejection) and `initial` (queued `profiles` SELECT). | `pg_stat_statements` recorded **203** `fetchArrayTypes` calls; `profiles` PK lookup executes in `0.19 ms` mean (`3.66 ms` max across 167 calls) with `postgres` role `statement_timeout = 2min`, zero locks, zero triggers, zero RLS policies. |
| Duplicate `Failed query: select ... from "profiles"` | `AppGroupLayout` (`src/app/(app)/layout.tsx:13`) and `JobsMapPage` (`src/app/(app)/page.tsx:18`) render in parallel and both await `React.cache(getCurrentProfile)`. When the cached promise rejects, both RSC subtrees log the Drizzle error. | Confirmed in stack trace and Next.js App Router parallel layout/page rendering. |
| Slow `/` loading (~15.6s cold, ~2.0–3.0s warm) | Four compounding bottlenecks: (1) `postgres.js` with `prepare: false` sends `Parse+Describe+Flush` then `Bind+Execute+Sync` (**2 RTTs = ~485 ms** per parameterized query vs ~240 ms on `pg`); (2) `getSessionUser()` calls `supabase.auth.getUser()` (**+300–800 ms HTTPS** on every SSR navigation); (3) `requireOnboardedUser()` blocks page/layout data queries sequentially; (4) `getFilteredJobsForUser()` runs 2 sequential `Promise.all` waves and `max: 5` pool queues concurrent queries. | Measured live RTTs (`Test 2: 485 ms` vs `253 ms`), `GET / 500 in 15.6s (next.js: 9.7s, proxy.ts: 2.8s, application-code: 3.1s)`, and code audit of all 6 `(app)` pages. |
| `[browser] Encountered a script tag while rendering React component` at `src/app/layout.tsx:34` | `node_modules/react-dom/cjs/react-dom-client.development.js:13042-13054` logs this only when `createInstance("script")` runs on the client. Triggered as a cascading side effect when SSR returns HTTP 500 and Next.js 16 dev mounts/re-renders `RootLayout` (`<ColorSchemeScript />`) on the client. | Verified in React 19.2 source and `ColorSchemeScript.mjs`. |
| Over-fetching on `/messages` & `/jobs/[jobId]/apply` + `/api/health` auth overhead | `/messages` calls full `getCommunityFeed(user.id)` (all posts, comments, votes, active jobs, anchor zones, companies) even though `MessagesView` only looks up thread `contextCompanyId` and `contextPostId`. `/jobs/[jobId]/apply` calls `getJobDetailById` (fetching `companyPosts`, `allCompanies`, `anchorZones` unused by `JobApplyView`). `proxy.ts` calls `getClaims()` even on `/api/health`. | Verified in `src/app/(app)/messages/page.tsx`, `src/features/messages/MessagesView.tsx`, `src/app/(app)/jobs/[jobId]/apply/page.tsx`, and `src/server/supabase/proxy.ts`. |

### 2. Request Waterfall: Before vs After (`GET /`)

```mermaid
sequenceDiagram
  participant B as "Browser"
  participant P as "proxy.ts"
  participant Auth as "Supabase Auth HTTPS"
  participant RSC as "Layout + JobsMapPage"
  participant DB as "Supabase Postgres (6543)"

  Note over B,DB: BEFORE (~2.0-3.0s warm, 4 sequential hops, 2 RTT/query on postgres.js)
  B->>P: "GET /"
  P->>RSC: "getClaims() local JWKS"
  RSC->>Auth: "getUser() HTTPS (~500ms)"
  Auth-->>RSC: "user"
  RSC->>DB: "SELECT profiles (~485ms, 2 RTT)"
  DB-->>RSC: "profile"
  RSC->>DB: "unread + jobs wave 1 (~485ms, 2 RTT)"
  DB-->>RSC: "wave 1 rows"
  RSC->>DB: "jobShifts + jobEditHistory (~485ms, 2 RTT)"
  DB-->>RSC: "wave 2 rows"
  RSC-->>B: "HTML"

  Note over B,DB: AFTER (~260ms warm, 1 DB RTT via pg max=10, zero extra Auth HTTPS)
  B->>P: "GET /"
  P->>RSC: "getClaims() local JWKS (~1-2ms)"
  RSC->>DB: "1 parallel RTT: profiles + unread + zones + busy + companies + photos + listings + shifts + history (~250ms)"
  DB-->>RSC: "all rows in 1 RTT"
  RSC-->>B: "HTML"
```

### 3. Route-by-Route Performance Impact Matrix

| Route | Before (Sequential Stages & Queries) | After (Sequential Stages & Queries) |
|---|---|---|
| `GET /` (`AppGroupLayout` + `JobsMapPage`) | 1 HTTPS `getUser` + 3 DB RTTs (2-RTT/query `postgres.js`, `max: 5` queuing) | 0 HTTPS + **1 DB RTT** (`pg`, `max: 10`, 9 parallel queries, 0 queuing) |
| `GET /community` | 1 HTTPS `getUser` + 3 DB RTTs (`profiles` -> `posts` -> `comments/votes`) | 0 HTTPS + **2 DB RTTs** (`profiles` + `posts/companies/jobs/zones` parallel -> `comments/votes`) |
| `GET /messages` | 1 HTTPS `getUser` + 3 DB RTTs + full `getCommunityFeed` (11+ queries) | 0 HTTPS + **2 DB RTTs** (`profiles` + `threads` parallel -> thread-scoped peers/messages/reads/context companies & posts only) |
| `GET /profile` | 1 HTTPS `getUser` + 3 DB RTTs (`profiles` -> `busy/apps/posts` -> `comments/votes`) | 0 HTTPS + **2 DB RTTs** (`profiles` + `busy/apps/posts` parallel -> `comments/votes`) |
| `GET /jobs/[jobId]` | 1 HTTPS `getUser` + 3 DB RTTs (`profiles` -> `targetRow` -> 8 detail queries) | 0 HTTPS + **2 DB RTTs** (`profiles` + `targetRow` parallel -> detail batch) |
| `GET /jobs/[jobId]/apply` | 1 HTTPS `getUser` + 3 DB RTTs + unused `companyPosts`/`allCompanies`/`anchorZones` (11 queries) | 0 HTTPS + **2 DB RTTs**, slim `getJobApplyDataById` (6 targeted queries, 0 unused payloads) |
| `GET /api/health` | `proxy.ts` `getClaims()` + 1 DB RTT (no retry) | **0 Auth calls** in `proxy.ts` + 1 DB RTT with `withDbRetry` |

### 4. Complete File Map (Strict Surgical Scope)

| File | Action | Single Responsibility |
|---|---|---|
| `package.json`, `yarn.lock` | Modify | Add `pg`, add dev `@types/pg`, remove `postgres` |
| `src/server/db/index.ts` | Modify | Singleton `pg.Pool` (`max: 10`), URL sanitizer, SSL resolver, `pool.on('error')`, Drizzle `NodePgDatabase` |
| `src/server/db/cliClient.ts` | Modify | CLI `pg.Pool` (`max: 1`) + `drizzle-orm/node-postgres` for `yarn db:seed` |
| `src/server/db/index.test.ts` | Modify | Unit tests pinning pool options, URL sanitization, SSL rules, `pool.on('error')`, singleton caching |
| `src/server/db/retry.ts` | Create | `isTransientDbError` + `withDbRetry` (idempotent reads only) |
| `src/server/db/retry.test.ts` | Create | Unit tests pinning transient vs non-transient classification, Drizzle `cause` unwrapping, retry counts |
| `src/server/supabase/proxy.ts` | Modify | Bypass `getClaims()` for `/api/health` only |
| `src/server/supabase/proxy.test.ts` | Modify | Pin zero `createServerClient`/`getClaims` calls for `/api/health` |
| `src/server/dal/auth.ts` | Modify | `getSessionUser` (`getClaims`), `getLiveSessionUser` (`getUser`), `mode` split in `requireAuth`/`requireOnboardedUser`, `withDbRetry` in `getOrCreateProfile` |
| `src/server/dal/jobs.ts` | Modify | 1-wave `Promise.all` + `anchorZoneIdPromise` + `withDbRetry` in `getFilteredJobsForUser`; add slim `getJobApplyDataById` |
| `src/server/dal/messages.ts` | Modify | Add `withDbRetry` in `getUnreadMessagesCount`; add slim `getMessagesPageData` returning only thread-referenced `contextCompanies` and `contextPosts` |
| `src/server/dal/dal.test.ts` | Modify | Update auth mocks for `getClaims` + `getUser`; pin single-wave jobs batching, `anchorZoneIdPromise`, `getJobApplyDataById`, `getMessagesPageData` |
| `src/app/api/health/route.ts` | Modify | Wrap `SELECT 1` with `withDbRetry` |
| `src/app/api/health/route.test.ts` | Modify | Pin transient `57014` recovery on retry and `503` when retries exhaust |
| `src/app/(app)/layout.tsx` | Modify | 1-RTT parallel `requireOnboardedUser` + `getUnreadMessagesCount` after `requireAuth` |
| `src/app/(app)/page.tsx` | Modify | 1-RTT parallel `requireOnboardedUser` + `getFilteredJobsForUser(..., { anchorZoneIdPromise })` |
| `src/app/(app)/community/page.tsx` | Modify | Parallel `requireOnboardedUser` + `getCommunityFeed` + `searchParams` after `requireAuth` |
| `src/app/(app)/messages/page.tsx` | Modify | Parallel `requireOnboardedUser` + `getMessagesPageData` + `searchParams` (replaces `getCommunityFeed`) |
| `src/app/(app)/profile/page.tsx` | Modify | Parallel `requireOnboardedUser` + `getBusyScheduleByUserId` + `getUserActivityHistory` + `searchParams` |
| `src/app/(app)/jobs/[jobId]/page.tsx` | Modify | Parallel `requireOnboardedUser` + `getJobDetailById` after `requireAuth` + UUID validation |
| `src/app/(app)/jobs/[jobId]/apply/page.tsx` | Modify | Parallel `requireOnboardedUser` + slim `getJobApplyDataById` after `requireAuth` + UUID validation |
| `src/app/(app)/routes-parallel.test.tsx` | Create | Unit tests pinning 1-RTT parallel dispatch & redirect safety for `AppGroupLayout`, `JobsMapPage`, `MessagesPage`, `JobApplyPage` |
| `AGENTS.md`, `docs/supabase-setup.md` | Modify | Update verified DB driver docs from `postgres` (`postgres.js`) to `pg` (`node-postgres`) |

---

## Global Constraints

- Follow [`AGENTS.md`](../../../AGENTS.md) Section 2: keep `import 'server-only';` on every runtime server module (`src/server/db/index.ts`, `src/server/db/retry.ts`, `src/server/dal/*`, `src/server/supabase/*`), never put `'server-only'` in `src/server/db/cliClient.ts`, keep dual URLs (`DATABASE_URL` port `6543`, `DIRECT_URL` port `5432`), and guarantee offline `yarn build` succeeds without `.env` / `.env.local`.
- Follow [`AGENTS.md`](../../../AGENTS.md) Section 4 and Section 5: keep `<ColorSchemeScript defaultColorScheme="auto" />` and `{...mantineHtmlProps}` untouched in [`src/app/layout.tsx`](../../../src/app/layout.tsx). If `<ColorSchemeScript />` still emits a React 19.2 script warning on a clean `200 OK` response during Task 7 live verification, **stop and report exact reproduction details to the user** before modifying `layout.tsx` or upgrading `@mantine/*`.
- Never read, echo, or commit `.env*` secrets. Package installation (`pg`, `@types/pg`, removing `postgres`) must occur only after explicit user approval.
- Never add cross-request TTL caches on catalog queries (data must stay fresh immediately after every mutation).
- Never wrap non-idempotent Server Action mutations (`src/server/actions/*`) in `withDbRetry`.
- Follow `superpowers:test-driven-development` strictly: failing test first -> observe failure -> minimal implementation -> verify pass -> commit.
- Verification before completion requires fresh exit-0 output from `yarn test`, `yarn format:check`, live `pg` + Drizzle array-type verification, and live `yarn dev` verification.

## Review Focus

1. **Idle socket drop by Supabase Supavisor on `pg.Pool`**: Supavisor terminates idle sockets server-side; without `pool.on('error', ...)`, Node.js crashes with an unhandled `'error'` event. Pinned in Task 1 (`src/server/db/index.test.ts`).
2. **Prisma `?pgbouncer=true` param & SSL edge cases**: `DATABASE_URL` containing `?pgbouncer=true`, URL-encoded special characters in passwords, remote Supabase hosts without `sslmode`, `localhost`/`127.0.0.1` local Postgres, and explicit `sslmode=disable` must all resolve safely without breaking connections. Pinned in Task 1 (`src/server/db/index.test.ts`).
3. **Non-transient errors must NEVER retry**: PostgreSQL constraint/syntax codes (`23505`, `23503`, `22P02`) and app errors (`UnauthorizedError`, `ForbiddenError`, `NEXT_REDIRECT`) must fail on attempt 1 without backoff delay, while Drizzle-wrapped `cause.code === '57014'` retries once. Pinned in Task 2 (`src/server/db/retry.test.ts`).
4. **Auth boundary split & redirect safety under `Promise.all`**: SSR read paths (`mode: 'redirect'`) must authenticate via `getClaims()` and redirect `/login` before touching Postgres; un-onboarded users (`scheduleSetupCompleted: false`) must still redirect `/schedule/setup` with zero `unhandledRejection` from sibling `Promise.all` reads; mutations/APIs (`mode: 'throw'`) must still enforce live `getUser()`. Pinned in Task 3 (`dal.test.ts`) and Task 6 (`routes-parallel.test.tsx`).
5. **Array columns (`weekday[]`, `text[]`, `uuid[]`) & `dedupeStats.expiredHiddenCount` accuracy**: `pg` + Drizzle `PgArray` must return native JS arrays for reads and serialize arrays cleanly for writes; `getFilteredJobsForUser` must ignore shifts/history whose `jobId` is absent from `listingRows` and preserve `expiredHiddenCount`; `getMessagesPageData` must return empty `companies`/`posts` with 0 extra queries when threads have no context IDs. Pinned in Task 4, Task 5 (`dal.test.ts`), and Task 7 (live DB verification).

---

### Task 1: Migrate Runtime & CLI Database Clients from `postgres` to `pg` (`drizzle-orm/node-postgres`)

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier). Requires explicit user approval before running `yarn add` / `yarn remove`.

**Files:**
- Modify: `package.json`, `yarn.lock`
- Modify: `src/server/db/index.ts`
- Modify: `src/server/db/cliClient.ts`
- Modify: `src/server/db/index.test.ts`

**Interfaces:**
- Produces from `src/server/db/index.ts`:
  - `export type AppDatabase = NodePgDatabase<typeof schema>;`
  - `export function getPgPoolOptions(nodeEnv?: string): { max: number; idleTimeoutMillis: number; connectionTimeoutMillis: number; allowExitOnIdle: boolean }`
  - `export function sanitizeDatabaseUrl(rawUrl: string): string`
  - `export function resolvePgSslConfig(rawUrl: string): false | { rejectUnauthorized: false }`
  - `export function getPool(): Pool`
  - `export function getDb(): AppDatabase`
  - `export const db: AppDatabase`
  - `export { schema }`
- Produces from `src/server/db/cliClient.ts`:
  - `export type CliDatabase = NodePgDatabase<typeof schema>;`
  - `export interface CliDbConnection { db: CliDatabase; pool: Pool; close: () => Promise<void>; }`
  - `export function resolveCliDatabaseUrl(overrideUrl?: string): string`
  - `export function createCliDb(overrideUrl?: string): CliDbConnection`

**Edge-Case Contract (`src/server/db/index.ts`):**
- `sanitizeDatabaseUrl`: parses via `new URL(rawUrl)`, removes `pgbouncer` query param (`searchParams.delete('pgbouncer')`), preserves all other params (e.g. `application_name`), credentials, host, port, and pathname; returns `rawUrl` unchanged if `new URL` throws.
- `resolvePgSslConfig`: returns `false` if hostname is `localhost`, `127.0.0.1`, or `::1`, OR if `searchParams.get('sslmode') === 'disable'`; otherwise returns `{ rejectUnauthorized: false }` (required for Supabase Supavisor TLS chains under Node 24).
- `getPgPoolOptions`:
  - `max: 10` (prevents queueing on 9-query 1-RTT `/` loads; Supavisor port `6543` handles hundreds of client sockets)
  - `connectionTimeoutMillis: 10_000`
  - `idleTimeoutMillis`: `20_000` in production, `60_000` in dev/test (avoids frequent cold reconnects while developing locally)
  - `allowExitOnIdle`: `true` in production (clean serverless container exit), `false` in dev/test
- `getPool()`: attaches `pool.on('error', (err) => { console.error('[db] Unexpected idle client error:', err.message); })` immediately upon creation.

- [ ] **Step 1: Swap packages (`pg`, `@types/pg`, remove `postgres`)**

Run (after user approval):
```bash
node .yarn/releases/yarn-4.18.1.cjs add pg
node .yarn/releases/yarn-4.18.1.cjs add -D @types/pg
node .yarn/releases/yarn-4.18.1.cjs remove postgres
```
Expected: `package.json` contains `pg` in `dependencies`, `@types/pg` in `devDependencies`, and no `postgres` entry.

- [ ] **Step 2: Write failing unit tests in `src/server/db/index.test.ts`**

Replace `src/server/db/index.test.ts` with tests covering:
```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mockPoolOn = vi.fn();
const mockPoolInstances: Array<{ options: unknown; on: typeof mockPoolOn }> = [];
const MockPool = vi.fn(function (this: Record<string, unknown>, options: unknown) {
  this.options = options;
  this.on = mockPoolOn;
  mockPoolInstances.push(this as unknown as { options: unknown; on: typeof mockPoolOn });
});

vi.mock('pg', () => ({
  Pool: MockPool,
}));

const mockDrizzle = vi.fn((pool: unknown, opts: unknown) => ({ __mockDb: true, pool, opts }));
vi.mock('drizzle-orm/node-postgres', () => ({
  drizzle: (pool: unknown, opts: unknown) => mockDrizzle(pool, opts),
}));

const mockGetServerEnv = vi.fn(() => ({
  databaseUrl:
    'postgresql://postgres.ref:sec%40ret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&application_name=web',
}));
vi.mock('@/lib/env', () => ({
  getServerEnv: () => mockGetServerEnv(),
}));

import {
  getDb,
  getPgPoolOptions,
  getPool,
  resolvePgSslConfig,
  sanitizeDatabaseUrl,
} from './index';

describe('server/db pg.Pool configuration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPoolInstances.length = 0;
    delete (globalThis as typeof globalThis & { __parttimeJobsDbCache?: unknown })
      .__parttimeJobsDbCache;
  });

  it('strips Prisma pgbouncer param while preserving credentials and other query params', () => {
    expect(
      sanitizeDatabaseUrl(
        'postgresql://postgres.ref:sec%40ret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&application_name=web'
      )
    ).toBe(
      'postgresql://postgres.ref:sec%40ret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?application_name=web'
    );
  });

  it('enables TLS for remote hosts and disables SSL for localhost or sslmode=disable', () => {
    expect(
      resolvePgSslConfig(
        'postgresql://postgres.ref:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres'
      )
    ).toEqual({ rejectUnauthorized: false });
    expect(resolvePgSslConfig('postgresql://postgres:pass@localhost:5432/postgres')).toBe(false);
    expect(resolvePgSslConfig('postgresql://postgres:pass@127.0.0.1:5432/postgres')).toBe(false);
    expect(
      resolvePgSslConfig(
        'postgresql://postgres.ref:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=disable'
      )
    ).toBe(false);
  });

  it('returns distinct idle and exit pool options for production vs development', () => {
    expect(getPgPoolOptions('production')).toEqual({
      max: 10,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true,
    });
    expect(getPgPoolOptions('development')).toEqual({
      max: 10,
      idleTimeoutMillis: 60_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: false,
    });
  });

  it('creates singleton pg.Pool with sanitized URL, SSL, error listener, and caches Drizzle instance', () => {
    const first = getPool();
    const second = getPool();

    expect(first).toBe(second);
    expect(MockPool).toHaveBeenCalledTimes(1);
    expect(MockPool).toHaveBeenCalledWith(
      expect.objectContaining({
        connectionString:
          'postgresql://postgres.ref:sec%40ret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?application_name=web',
        ssl: { rejectUnauthorized: false },
        max: 10,
        connectionTimeoutMillis: 10_000,
      })
    );
    expect(mockPoolOn).toHaveBeenCalledWith('error', expect.any(Function));

    const dbFirst = getDb();
    const dbSecond = getDb();
    expect(dbFirst).toBe(dbSecond);
    expect(mockDrizzle).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 3: Run `src/server/db/index.test.ts` to verify failure (RED)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/db/index.test.ts`
Expected: FAIL (`getPool`, `sanitizeDatabaseUrl`, `resolvePgSslConfig`, `getPgPoolOptions` not exported; `postgres` removed).

- [ ] **Step 4: Implement `pg.Pool` in `src/server/db/index.ts` and `src/server/db/cliClient.ts`**

- Update `src/server/db/index.ts`:
  - Import `drizzle, type NodePgDatabase` from `'drizzle-orm/node-postgres'` and `Pool` from `'pg'`.
  - Export `AppDatabase`, `sanitizeDatabaseUrl`, `resolvePgSslConfig`, `getPgPoolOptions`, `getPool`, `getDb`, `db` Proxy, `schema`.
  - Keep `import 'server-only';` and lazy initialization so `yarn build` succeeds without `.env`.
- Update `src/server/db/cliClient.ts`:
  - Import `drizzle, type NodePgDatabase` from `'drizzle-orm/node-postgres'` and `Pool` from `'pg'`.
  - Reuse the same URL sanitization and SSL logic (via pure helper or local helper without `'server-only'` import so `tsx src/server/db/seed.ts` works outside Next.js!).
  - Create `new Pool({ connectionString, ssl, max: 1, connectionTimeoutMillis: 10_000 })`, attach `pool.on('error', ...)`, return `{ db, pool, close: async () => { await pool.end(); } }`.
  - Verify `src/server/db/seed.ts` only destructures `{ db, close }` from `createCliDb()` (no dependency on `.sql`).

- [ ] **Step 5: Run DB unit tests to verify pass (GREEN)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/db/index.test.ts src/server/db/seed.test.ts`
Expected: PASS on all tests.

- [ ] **Step 6: Commit Task 1**

```bash
git add package.json yarn.lock src/server/db/index.ts src/server/db/cliClient.ts src/server/db/index.test.ts
git commit -m "refactor(db): migrate runtime and cli postgres clients to pg node-postgres"
```

---

### Task 2: Add Selective Transient-Error Retry Helper (`withDbRetry`) for Idempotent Reads

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Create: `src/server/db/retry.ts`
- Create: `src/server/db/retry.test.ts`
- Modify: `src/server/dal/auth.ts`
- Modify: `src/server/dal/messages.ts`
- Modify: `src/app/api/health/route.ts`
- Modify: `src/app/api/health/route.test.ts`

**Interfaces:**
- Produces from `src/server/db/retry.ts`:
  - `export function isTransientDbError(error: unknown): boolean`
  - `export interface DbRetryOptions { maxRetries?: number; baseDelayMs?: number }`
  - `export async function withDbRetry<T>(operation: () => Promise<T>, options?: DbRetryOptions): Promise<T>`
- Consumes: none (`import 'server-only';`).

**Edge-Case Contract (`src/server/db/retry.ts`):**
- Unwraps `error.cause` up to depth 3 (Drizzle wraps driver errors as `DrizzleQueryError { cause: DatabaseError { code: '57014' } }`).
- Transient PostgreSQL SQLSTATE codes: `57014` (`query_canceled` / statement timeout), `57P01` (`admin_shutdown`), `57P02` (`crash_shutdown`), `57P03` (`cannot_connect_now`), `08000`, `08001`, `08003`, `08006` (connection exceptions).
- Transient Node/pg socket codes: `ECONNRESET`, `ETIMEDOUT`, `EPIPE`, `ECONNREFUSED`.
- Transient message regex (case-insensitive): `/canceling statement due to statement timeout|connection terminated unexpectedly|client has encountered a connection error|timeout expired|connect_timeout/i`.
- Non-transient errors (`23505`, `23503`, `22P02`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, Next.js `NEXT_REDIRECT` digest errors, generic validation errors): MUST return `false` and rethrow on attempt 1 with 0 delay.
- Default retry budget: `maxRetries = 1` (at most 2 total attempts), `baseDelayMs = 150` (sleeps `baseDelayMs * (attempt + 1)` before retry).

- [ ] **Step 1: Write failing tests in `src/server/db/retry.test.ts` and `src/app/api/health/route.test.ts`**

Create `src/server/db/retry.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { ForbiddenError, UnauthorizedError } from '@/server/dal/errors';
import { isTransientDbError, withDbRetry } from './retry';

describe('server/db/retry', () => {
  it('classifies transient postgres and socket errors including Drizzle-wrapped causes', () => {
    expect(isTransientDbError({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(true);
    expect(
      isTransientDbError(
        new Error('Failed query', { cause: { code: '57014', message: 'statement timeout' } })
      )
    ).toBe(true);
    expect(isTransientDbError(new Error('Failed query', { cause: { code: '08006' } }))).toBe(true);
    expect(isTransientDbError({ code: 'ECONNRESET', message: 'read ECONNRESET' })).toBe(true);
    expect(isTransientDbError(new Error('Connection terminated unexpectedly'))).toBe(true);
  });

  it('does NOT classify constraint, syntax, domain, or redirect errors as transient', () => {
    expect(isTransientDbError({ code: '23505', message: 'duplicate key value' })).toBe(false);
    expect(isTransientDbError(new Error('Failed query', { cause: { code: '22P02' } }))).toBe(false);
    expect(isTransientDbError(new UnauthorizedError())).toBe(false);
    expect(isTransientDbError(new ForbiddenError('SCHEDULE_SETUP_REQUIRED'))).toBe(false);
    expect(isTransientDbError(Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/login;307;' }))).toBe(false);
  });

  it('retries once on transient error and resolves when second attempt succeeds', async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('Failed query', { cause: { code: '57014' } }))
      .mockResolvedValueOnce('ok');

    await expect(withDbRetry(operation, { maxRetries: 1, baseDelayMs: 0 })).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('rethrows immediately without retrying on non-transient errors', async () => {
    const constraintErr = new Error('Failed query', { cause: { code: '23505' } });
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(constraintErr);

    await expect(withDbRetry(operation, { maxRetries: 2, baseDelayMs: 0 })).rejects.toBe(
      constraintErr
    );
    expect(operation).toHaveBeenCalledTimes(1);
  });

  it('stops after maxRetries and rethrows the last transient error', async () => {
    const timeoutErr = new Error('Failed query', { cause: { code: '57014' } });
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(timeoutErr);

    await expect(withDbRetry(operation, { maxRetries: 1, baseDelayMs: 0 })).rejects.toBe(
      timeoutErr
    );
    expect(operation).toHaveBeenCalledTimes(2);
  });
});
```

In `src/app/api/health/route.test.ts`, add a test case asserting that when `mockExecute` rejects once with `new Error('Failed query', { cause: { code: '57014' } })` and resolves on the 2nd call, `GET()` returns `200 { ok: true, db: 'connected' }` with `mockExecute` called twice.

- [ ] **Step 2: Run tests to verify failure (RED)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/db/retry.test.ts src/app/api/health/route.test.ts`
Expected: FAIL (`./retry` missing, health retry test fails).

- [ ] **Step 3: Implement `src/server/db/retry.ts` and integrate into idempotent reads**

- Implement `src/server/db/retry.ts` per the Edge-Case Contract above.
- Wrap idempotent read/bootstrap DB operations:
  - `src/server/dal/auth.ts`: wrap profile lookup/bootstrap inside `getOrCreateProfile` with `withDbRetry` (note: `INSERT ... ON CONFLICT DO NOTHING` + re-SELECT is idempotent).
  - `src/server/dal/messages.ts`: wrap `getUnreadMessagesCount` query with `withDbRetry`.
  - `src/app/api/health/route.ts`: wrap `db.execute(sql\`SELECT 1\`)` with `withDbRetry`.
  - (Task 4 and Task 5 will wrap `getFilteredJobsForUser`, `getJobApplyDataById`, and `getMessagesPageData`.)
- Keep `src/server/actions/*` untouched (never retry mutations).

- [ ] **Step 4: Run tests to verify pass (GREEN)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/db/retry.test.ts src/app/api/health/route.test.ts src/server/dal/dal.test.ts`
Expected: PASS on all suites.

- [ ] **Step 5: Commit Task 2**

```bash
git add src/server/db/retry.ts src/server/db/retry.test.ts src/server/dal/auth.ts src/server/dal/messages.ts src/app/api/health/route.ts src/app/api/health/route.test.ts
git commit -m "feat(db): add selective transient retry helper for idempotent read queries"
```

---

### Task 3: Split Auth Verification (`getClaims` SSR Fast Path vs `getUser` Live Path) & Bypass `/api/health` in `proxy.ts`

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/server/supabase/proxy.ts`
- Modify: `src/server/supabase/proxy.test.ts`
- Modify: `src/server/dal/auth.ts`
- Modify: `src/server/dal/dal.test.ts`

**Interfaces:**
- Produces from `src/server/dal/auth.ts`:
  - `export const getSessionUser: () => Promise<SessionAuthUser | null>` (React `cache`-deduped; uses `supabase.auth.getClaims()` local JWKS verification)
  - `export const getLiveSessionUser: () => Promise<SessionAuthUser | null>` (React `cache`-deduped; uses `supabase.auth.getUser()` live Supabase Auth verification)
  - `export const getCurrentProfile: () => Promise<{ user: SessionAuthUser; profile: StudentProfile } | null>` (uses `getSessionUser()`)
  - `export async function requireAuth(opts?: { mode?: 'redirect' | 'throw' }): Promise<SessionAuthUser>` (`redirect` -> `getSessionUser()`, `throw` -> `getLiveSessionUser()`)
  - `export async function requireOnboardedUser(opts?: { mode?: 'redirect' | 'throw' }): Promise<{ user: SessionAuthUser; profile: StudentProfile }>` (`redirect` -> `getCurrentProfile()`, `throw` -> `getLiveSessionUser()` + `getOrCreateProfile(user)`)

**Edge-Case Contract:**
- `src/server/supabase/proxy.ts`: before `createServerClient(...)`, if `request.nextUrl.pathname === '/api/health'`, return `NextResponse.next({ request })` immediately with 0 Supabase client/auth calls.
- `getSessionUser()` claim parsing:
  - Calls `const { data, error } = await supabase.auth.getClaims()`.
  - If `error || !data?.claims || typeof data.claims.sub !== 'string' || !data.claims.sub.trim()`, return `null`.
  - `email`: `typeof data.claims.email === 'string' ? data.claims.email.trim().toLowerCase() : ''`.
  - `userMetadata`: `data.claims.user_metadata && typeof data.claims.user_metadata === 'object' ? (data.claims.user_metadata as Record<string, unknown>) : {}`.
  - `emailConfirmedAt`: `userMetadata.email_verified === true ? 'verified' : null` (preserves `isVerifiedStudentEmail(email, emailConfirmedAt)` for `.edu.vn` accounts).
- `getLiveSessionUser()` keeps exact `supabase.auth.getUser()` behavior so `mode: 'throw'` (every Server Action and API route) always checks live session revocation against Supabase Auth.

- [ ] **Step 1: Write failing tests in `src/server/supabase/proxy.test.ts` and `src/server/dal/dal.test.ts`**

- In `src/server/supabase/proxy.test.ts`:
  - Update the `/api/health` test to assert `expect(mockCreateServerClient).not.toHaveBeenCalled()` and `expect(mockGetClaims).not.toHaveBeenCalled()` when requesting `/api/health`, while `/login` still runs `updateSession`.
- In `src/server/dal/dal.test.ts`:
  - Extend the `@/server/supabase/server` mock to provide both `getClaims: mockGetClaims` and `getUser: mockGetUser`.
  - Add unit tests asserting:
    1. `getSessionUser()` calls `mockGetClaims` (not `mockGetUser`), normalizes `email`, maps `user_metadata.email_verified === true` to a non-null `emailConfirmedAt`, and returns `null` on missing/invalid `claims.sub` or `error`.
    2. `requireAuth({ mode: 'redirect' })` and `requireOnboardedUser({ mode: 'redirect' })` use `mockGetClaims` only (never calling `mockGetUser`), redirecting to `/login` when claims are absent or `/schedule/setup` when `scheduleSetupCompleted === false`.
    3. `requireAuth({ mode: 'throw' })` and `requireOnboardedUser({ mode: 'throw' })` call `mockGetUser` (never relying solely on `mockGetClaims`), throwing `UnauthorizedError` when `getUser()` rejects/returns `null`, and `ForbiddenError('SCHEDULE_SETUP_REQUIRED')` when `scheduleSetupCompleted === false`.

- [ ] **Step 2: Run tests to verify failure (RED)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/supabase/proxy.test.ts src/server/dal/dal.test.ts`
Expected: FAIL (`/api/health` still instantiates Supabase client; `getSessionUser` still calls `getUser` instead of `getClaims`).

- [ ] **Step 3: Implement changes in `src/server/supabase/proxy.ts` and `src/server/dal/auth.ts`**

- In `src/server/supabase/proxy.ts`: add early bypass `if (request.nextUrl.pathname === '/api/health') { return NextResponse.next({ request }); }` right after the `isSupabaseConfigured()` check.
- In `src/server/dal/auth.ts`: implement `getSessionUser` (`getClaims`), `getLiveSessionUser` (`getUser`), and the `mode === 'throw'` vs `mode === 'redirect'` split in `requireAuth` and `requireOnboardedUser`.

- [ ] **Step 4: Run tests to verify pass (GREEN)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/supabase/proxy.test.ts src/server/dal/dal.test.ts src/app/api/auth/callback/route.test.ts`
Expected: PASS on all suites.

- [ ] **Step 5: Commit Task 3**

```bash
git add src/server/supabase/proxy.ts src/server/supabase/proxy.test.ts src/server/dal/auth.ts src/server/dal/dal.test.ts
git commit -m "perf(auth): use getClaims fast path for SSR reads and bypass proxy auth on /api/health"
```

---

### Task 4: Collapse `getFilteredJobsForUser` to 1 Wave & Add Slim `getJobApplyDataById`

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/server/dal/jobs.ts`
- Modify: `src/server/dal/dal.test.ts`

**Interfaces:**
- Consumes: `getDb()` from `src/server/db`, `withDbRetry` from `src/server/db/retry.ts`, `getAnchorZones` / `getBusyScheduleByUserId` from `src/server/dal/profile.ts`, `loadCompaniesWithPhotos` / `mapCompanyRow` from `src/server/dal/community.ts`, `getExistingApplicationForJob` from `src/server/dal/applications.ts`.
- Produces from `src/server/dal/jobs.ts`:
  - Extended `JobsFilterInput`: adds optional `anchorZoneIdPromise?: Promise<string | null>` so `JobsMapPage` can share the in-flight `profiles` promise from `requireOnboardedUser` without querying `profiles` a second time.
  - `export interface JobApplyPayload { job: CanonicalJob; company: Company; shifts: JobShift[]; scheduleMatch: JobScheduleMatch; existingApplication: ApplicationRecord | null; }`
  - `export async function getJobApplyDataById(userId: string, jobId: string): Promise<JobApplyPayload | null>`

**Edge-Case Contract:**
- `getFilteredJobsForUser`:
  - Skips the `profiles` table query whenever `filter?.zoneId` OR `filter?.anchorZoneIdPromise` is provided.
  - Queries `[profileRows, resolvedAnchorZoneId, zones, busySchedule, allCompanies, listingRows, shiftRows, historyRows]` in **one single `Promise.all`** wrapped in `withDbRetry(...)` (when `anchorZoneIdPromise` is passed, await it inside `Promise.all` via `filter.anchorZoneIdPromise.catch(() => null)` so a rejected onboarding redirect never triggers an unhandled rejection).
  - Builds `listingIdSet = new Set(listingRows.map((row) => row.id))` and filters `shiftRows` and `historyRows` against `listingIdSet` so orphaned records are ignored.
  - Preserves `deduplicateAndFilterJobs(rawJobs)` so `dedupeStats.expiredHiddenCount` and `mergedDuplicatesCount` stay 100% identical.
- `getJobApplyDataById(userId, jobId)`:
  - Validates `uuidSchema.safeParse(jobId).success` before touching DB; returns `null` immediately on invalid UUID.
  - Wave 1: fetches `[targetRow]` (`jobListings WHERE id = jobId LIMIT 1`). Returns `null` if missing.
  - Wave 2 (1 parallel batch via `withDbRetry`): fetches ONLY `[siblingRows, shiftRows, historyRows, companyRows, photoRows, busySchedule, existingApplication]` — strictly scoped to `targetRow.companyId` and `targetRow.id`, **never** querying `communityPosts`, `postComments`, `postHelpfulVotes`, `anchorZones`, or other companies.

- [ ] **Step 1: Write failing unit tests in `src/server/dal/dal.test.ts`**

Add tests in `src/server/dal/dal.test.ts`:
1. `getFilteredJobsForUser` concurrency test: use a manually deferred promise for `jobListings` and verify `jobShifts` and `jobEditHistory` are queried **before** `jobListings` resolves; also assert shifts/history belonging to an unknown `jobId` are ignored.
2. `getFilteredJobsForUser` with `filter.anchorZoneIdPromise`: assert `profiles` table is NOT queried and the resolved `anchorZoneId` selects the matching anchor zone.
3. `getJobApplyDataById`:
   - Returns `null` without calling `getDb` for invalid UUIDs.
   - Returns `{ job, company, shifts, scheduleMatch, existingApplication }` and asserts `queriedTables` does NOT contain `communityPosts`, `postComments`, `postHelpfulVotes`, or `anchorZones`.

- [ ] **Step 2: Run `src/server/dal/dal.test.ts` to verify failure (RED)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/dal/dal.test.ts`
Expected: FAIL (`jobShifts` not dispatched before `jobListings` resolves; `getJobApplyDataById` not exported).

- [ ] **Step 3: Implement single-wave `getFilteredJobsForUser` and `getJobApplyDataById` in `src/server/dal/jobs.ts`**

- Refactor `getFilteredJobsForUser` to a single `withDbRetry(() => Promise.all([...]))` wave with `listingIdSet` filtering and `anchorZoneIdPromise` support.
- Extract shared canonical job builder helper (`buildCanonicalJobDetail`) reused by both `getJobDetailById` and `getJobApplyDataById` (DRY).
- Implement `getJobApplyDataById` using `mapCompanyRow` from `./community` on the single target company and its photos.

- [ ] **Step 4: Run tests to verify pass (GREEN)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/dal/dal.test.ts src/app/api/jobs/route.test.ts`
Expected: PASS on all suites.

- [ ] **Step 5: Commit Task 4**

```bash
git add src/server/dal/jobs.ts src/server/dal/dal.test.ts
git commit -m "perf(jobs): collapse jobs fetch to 1 wave and add slim getJobApplyDataById loader"
```

---

### Task 5: Add Slim `getMessagesPageData` Loader (Eliminate `getCommunityFeed` Over-Fetching on `/messages`)

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/server/dal/messages.ts`
- Modify: `src/server/dal/community.ts` (export helper if needed to hydrate posts by IDs cleanly, or query by `inArray(communityPosts.id, contextPostIds)`)
- Modify: `src/server/dal/dal.test.ts`

**Interfaces:**
- Produces from `src/server/dal/community.ts`:
  - `export async function getCommunityPostsByIds(viewerUserId: string, postIds: readonly string[]): Promise<CommunityPost[]>` (reuses `queryHydratedCommunityPosts(viewerUserId, inArray(communityPosts.id, validIds))`, returns `[]` with 0 DB queries when `validIds.length === 0`)
  - `export async function loadCompaniesWithPhotosByIds(companyIds: readonly string[], db?: AppDatabase): Promise<Company[]>` (returns `[]` with 0 DB queries when `companyIds.length === 0`, otherwise fetches only matching `companies` + `companyPhotos` in parallel)
- Produces from `src/server/dal/messages.ts`:
  - `export interface MessagesPageData { threads: ChatThread[]; unreadTotal: number; contextJobIdByCompanyId: Record<string, string>; companies: Company[]; posts: CommunityPost[]; }`
  - `export async function getMessagesPageData(userId: string): Promise<MessagesPageData>`

**Edge-Case Contract:**
- Invalid `userId` UUID or user with 0 threads: returns `{ threads: [], unreadTotal: 0, contextJobIdByCompanyId: {}, companies: [], posts: [] }` without querying `companies`, `companyPhotos`, `communityPosts`, or `anchorZones`.
- User with threads referencing `contextCompanyId` and/or `contextPostId`: fetches ONLY those referenced companies + photos and posts inside the **same Wave 2 `Promise.all`** as `peerProfiles`, `peerReviewRows`, `messageRows`, `readRows`, and `activeContextJobs` (wrapped in `withDbRetry`).
- Never queries `anchorZones` or unrelated posts/companies.
- Existing `getThreadsForUser(userId)` keeps its exact signature and behavior (zero breaking change).

- [ ] **Step 1: Write failing tests in `src/server/dal/dal.test.ts`**

Add tests for `getMessagesPageData`:
1. Returns empty payload without touching DB for malformed `userId`.
2. When user has threads with `contextCompanyId = null` and `contextPostId = null`, returns mapped threads and asserts `queriedTables` does NOT include `companies`, `companyPhotos`, or `anchorZones`.
3. When user has a thread with `contextCompanyId = COMPANY_1` and `contextPostId = POST_1`, returns scoped `companies` and `posts` matching those IDs without querying `anchorZones`.

- [ ] **Step 2: Run `src/server/dal/dal.test.ts` to verify failure (RED)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/dal/dal.test.ts`
Expected: FAIL (`getMessagesPageData` not exported).

- [ ] **Step 3: Implement `getCommunityPostsByIds`, `loadCompaniesWithPhotosByIds`, and `getMessagesPageData`**

- In `src/server/dal/community.ts`: export `getCommunityPostsByIds` and `loadCompaniesWithPhotosByIds` (strictly filtering valid UUIDs and returning `[]` immediately when empty).
- In `src/server/dal/messages.ts`: extract internal thread hydration helper shared by `getThreadsForUser` and `getMessagesPageData`, fetching `contextCompanies` and `contextPosts` inside the same Wave 2 `Promise.all` wrapped in `withDbRetry`.

- [ ] **Step 4: Run tests to verify pass (GREEN)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/server/dal/dal.test.ts`
Expected: PASS on all suites.

- [ ] **Step 5: Commit Task 5**

```bash
git add src/server/dal/community.ts src/server/dal/messages.ts src/server/dal/dal.test.ts
git commit -m "perf(messages): add thread-scoped getMessagesPageData to eliminate community over-fetching"
```

---

### Task 6: Wire 1-RTT Parallel Loading Across `AppGroupLayout` and All 6 `(app)` Pages

**Skills & Subagents:** `test-driven-development` (parent agent, `inherit` tier).

**Files:**
- Modify: `src/app/(app)/layout.tsx`
- Modify: `src/app/(app)/page.tsx`
- Modify: `src/app/(app)/community/page.tsx`
- Modify: `src/app/(app)/messages/page.tsx`
- Modify: `src/app/(app)/profile/page.tsx`
- Modify: `src/app/(app)/jobs/[jobId]/page.tsx`
- Modify: `src/app/(app)/jobs/[jobId]/apply/page.tsx`
- Create: `src/app/(app)/routes-parallel.test.tsx`

**Interfaces:**
- Consumes: `requireAuth`, `requireOnboardedUser` from `src/server/dal/auth.ts`; `getFilteredJobsForUser`, `getJobDetailById`, `getJobApplyDataById` from `src/server/dal/jobs.ts`; `getUnreadMessagesCount`, `getMessagesPageData` from `src/server/dal/messages.ts`; `getCommunityFeed` from `src/server/dal/community.ts`; `getBusyScheduleByUserId`, `getUserActivityHistory` from `src/server/dal/profile.ts`.
- Produces: unchanged UI prop contracts for `AppLayout`, `JobsMapView`, `CommunityFeedView`, `MessagesView`, `ProfileScheduleView`, `JobDetailView`, and `JobApplyView`.

**Exact Parallel Pattern per Route:**
1. **`src/app/(app)/layout.tsx` (`AppGroupLayout`)**:
   ```ts
   const user = await requireAuth({ mode: 'redirect' });
   const [{ profile }, unreadTotal] = await Promise.all([
     requireOnboardedUser({ mode: 'redirect' }),
     getUnreadMessagesCount(user.id),
   ]);
   ```
2. **`src/app/(app)/page.tsx` (`JobsMapPage`)**:
   ```ts
   const [resolvedSearchParams, user] = await Promise.all([
     searchParams,
     requireAuth({ mode: 'redirect' }),
   ]);
   const onboardedPromise = requireOnboardedUser({ mode: 'redirect' });
   const anchorZoneIdPromise = onboardedPromise.then(
     ({ profile }) => profile.anchorZoneId ?? null,
     () => null
   );
   const [, { items, anchorZone, dedupeStats, syncedAt }] = await Promise.all([
     onboardedPromise,
     getFilteredJobsForUser(user.id, { radiusKm: 10, anchorZoneIdPromise }),
   ]);
   ```
3. **`src/app/(app)/community/page.tsx` (`CommunityPage`)**:
   - `const [params, user] = await Promise.all([searchParams, requireAuth({ mode: 'redirect' })]);`
   - `const [{ profile }, feed] = await Promise.all([requireOnboardedUser({ mode: 'redirect' }), getCommunityFeed(user.id)]);`
4. **`src/app/(app)/messages/page.tsx` (`MessagesPage`)**:
   - `const [params, user] = await Promise.all([searchParams, requireAuth({ mode: 'redirect' })]);`
   - `const [{ profile }, data] = await Promise.all([requireOnboardedUser({ mode: 'redirect' }), getMessagesPageData(user.id)]);`
   - Pass `initialThreads={data.threads}`, `companies={data.companies}`, `posts={data.posts}`, `contextJobIdByCompanyId={data.contextJobIdByCompanyId}` to `<MessagesView />`.
5. **`src/app/(app)/profile/page.tsx` (`ProfilePage`)**:
   - `const [params, user] = await Promise.all([searchParams, requireAuth({ mode: 'redirect' })]);`
   - `const [{ profile }, initialBusySchedule, { applications, myPosts }] = await Promise.all([requireOnboardedUser({ mode: 'redirect' }), getBusyScheduleByUserId(user.id), getUserActivityHistory(user.id)]);`
6. **`src/app/(app)/jobs/[jobId]/page.tsx` (`JobDetailPage`)**:
   - Validate `jobId` UUID first (if invalid -> `notFound()` with 0 auth/DB calls).
   - `const user = await requireAuth({ mode: 'redirect' });`
   - `const [, detail] = await Promise.all([requireOnboardedUser({ mode: 'redirect' }), getJobDetailById(user.id, parsedId.data)]);`
7. **`src/app/(app)/jobs/[jobId]/apply/page.tsx` (`JobApplyPage`)**:
   - Validate `jobId` UUID first (if invalid -> `notFound()` with 0 auth/DB calls).
   - `const user = await requireAuth({ mode: 'redirect' });`
   - `const [{ profile }, detail] = await Promise.all([requireOnboardedUser({ mode: 'redirect' }), getJobApplyDataById(user.id, parsedId.data)]);`

- [ ] **Step 1: Write failing tests in `src/app/(app)/routes-parallel.test.tsx`**

Create `src/app/(app)/routes-parallel.test.tsx` (mocking DAL modules and view components) pinning:
1. `AppGroupLayout`: dispatches `getUnreadMessagesCount(user.id)` **before** `requireOnboardedUser` resolves (proving 1-RTT parallelism), and never calls `getUnreadMessagesCount` when `requireAuth` redirects.
2. `JobsMapPage`: dispatches `getFilteredJobsForUser` with `anchorZoneIdPromise` **before** `requireOnboardedUser` resolves, and cleanly propagates `NEXT_REDIRECT:/schedule/setup` without unhandled rejection if `requireOnboardedUser` rejects while `getFilteredJobsForUser` is pending.
3. `MessagesPage`: calls `getMessagesPageData(user.id)` in parallel with `requireOnboardedUser` and never imports/calls `getCommunityFeed`.
4. `JobApplyPage`: calls `getJobApplyDataById(user.id, jobId)` in parallel with `requireOnboardedUser` and never calls `getJobDetailById`.

- [ ] **Step 2: Run `src/app/(app)/routes-parallel.test.tsx` to verify failure (RED)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/app/(app)/routes-parallel.test.tsx`
Expected: FAIL because current layout/pages await `requireOnboardedUser` sequentially and call `getCommunityFeed` / `getJobDetailById`.

- [ ] **Step 3: Refactor `AppGroupLayout` and all 6 `(app)` pages per the Exact Parallel Pattern above**

Implement all 7 files cleanly while keeping Server Component boundaries intact (`'use client'` never added to pages/layouts) and preserving all existing props and `notFound()` / `redirect()` behaviors.

- [ ] **Step 4: Run route and feature tests to verify pass (GREEN)**

Run: `node .yarn/releases/yarn-4.18.1.cjs vitest src/app/(app)/routes-parallel.test.tsx src/features/jobs/JobsFlows.test.tsx`
Expected: PASS on all tests.

- [ ] **Step 5: Commit Task 6**

```bash
git add src/app/(app)/layout.tsx src/app/(app)/page.tsx src/app/(app)/community/page.tsx src/app/(app)/messages/page.tsx src/app/(app)/profile/page.tsx src/app/(app)/jobs/[jobId]/page.tsx src/app/(app)/jobs/[jobId]/apply/page.tsx src/app/(app)/routes-parallel.test.tsx
git commit -m "perf(app): parallelize auth onboarding check with page reads across all app routes"
```

---

### Task 7: Update Documentation & Run Full Automated + Live Verification

**Skills & Subagents:** `verification-before-completion` (parent agent, `inherit` tier).

**Files:**
- Modify: `AGENTS.md`
- Modify: `docs/supabase-setup.md`

**Interfaces:**
- Produces: accurate documentation reflecting `pg` (`drizzle-orm/node-postgres`) + verified clean test/build/live-dev evidence.

- [ ] **Step 1: Update `AGENTS.md` and `docs/supabase-setup.md`**

- In `AGENTS.md` Section 1: replace `postgres` `^3.4.5` with `pg` (exact installed range from `package.json`) and `@types/pg`.
- In `AGENTS.md` Section 2.3: update runtime note from `postgres.js` (`prepare: false`) to `pg` (`node-postgres` unnamed parameterized queries via `pg.Pool`, `max: 10`, compatible with Supavisor Transaction Pooler port `6543`).
- In `docs/supabase-setup.md` Section 3: update `DATABASE_URL` explanation from `postgres.js` (`prepare: false`) to `pg` (`node-postgres`, unnamed parameterized queries compatible with Supabase Transaction Pooler port `6543`, automatic stripping of Prisma `?pgbouncer=true` param). Follow Global Markdown Standards (relative links only, zero raw emojis, explicit code-fence languages).

- [ ] **Step 2: Run full automated quality gate**

Run:
```bash
node .yarn/releases/yarn-4.18.1.cjs test
node .yarn/releases/yarn-4.18.1.cjs format:check
```
Expected: ALL 7 checks (`typecheck`, `lint`, `stylelint`, `ui:lint`, `vitest`, `build`, `format:check`) exit `0`.

- [ ] **Step 3: Verify offline `yarn build` resilience**

Confirm `next build` succeeds cleanly even when `DATABASE_URL` and `NEXT_PUBLIC_SUPABASE_URL` are unset (matches `AGENTS.md` Section 2.4).

- [ ] **Step 4: Run live `pg` + Drizzle array & latency verification**

Run a non-secret read-only verification script against `.env` confirming:
1. `job_shifts.days` (`weekday[]`) returns native JS array (`Array.isArray(...) === true`).
2. `profiles.skills` (`text[]`) returns native JS array (`Array.isArray(...) === true`).
3. Warm parameterized `SELECT ... FROM profiles WHERE id = $1 LIMIT $2` via `pg.Pool` executes in **1 RTT (~240 ms)** instead of 2 RTTs (~485 ms).

- [ ] **Step 5: Run live `yarn dev` verification (server + browser)**

1. Start `yarn dev` and inspect:
   - `GET http://localhost:3000/api/health` -> `200 { "ok": true, "db": "connected" }`, zero auth overhead in `proxy.ts`.
   - `GET http://localhost:3000/` -> confirm zero `57014: canceling statement due to statement timeout`, zero `unhandledRejection`, zero `Failed query` logs, and record cold & warm timings.
2. Inspect browser console on `http://localhost:3000/`:
   - Confirm zero `[browser] Encountered a script tag while rendering React component` warnings on `<ColorSchemeScript />` under normal `200`/`307` SSR responses.
   - **Contingency rule**: If the `<ColorSchemeScript />` warning still appears on a clean `200 OK` response, DO NOT remove `<ColorSchemeScript />` or edit `src/app/layout.tsx` silently; capture exact console trace + reproduction steps and report to the user for a decision.

- [ ] **Step 6: Commit documentation updates**

```bash
git add AGENTS.md docs/supabase-setup.md
git commit -m "docs: update database driver stack and setup guide for pg node-postgres"
```
