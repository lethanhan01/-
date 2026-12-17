# Hydration Mismatch Fix & SSR Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the `AppLayout` color-scheme hydration mismatch (and its `auto` + OS dark-mode bug), eliminate the `MessagesView` render-time `new Date()` hydration hazard, and lock both behind SSR + `hydrateRoot` regression tests and updated Mantine documentation.

**Architecture:** Extract the header theme button into an isolated `ColorSchemeToggle` client component that always renders both `IconSun` and `IconMoon` identically on server and client, switching visibility purely via CSS (`@mixin dark` driven by `data-mantine-color-scheme` from `<ColorSchemeScript />`), while deferring the dynamic tooltip label behind `useMounted()` + `useComputedColorScheme('light', { getInitialValueInEffect: true })`. In `MessagesView`, replace render-time `new Date()` inside `formatMessageTime` with a deterministic `initialTodayDateStr` snapshot passed from the Server Component (`src/app/(app)/messages/page.tsx`).

**Tech Stack:** Next.js 16.5 (App Router, Turbopack), React 19 (`react-dom/server`, `react-dom/client`), Mantine 9.8.0 (`@mantine/core`, `@mantine/hooks`, `postcss-preset-mantine`), `@tabler/icons-react`, Vitest + `@testing-library/react`.

**Spec:** Agreed via `/grill-me` interview on 2026-12-17 (root cause traced from `src/components/Layout/AppLayout.tsx`, `node_modules/@mantine/core` `useProviderColorScheme` / `useComputedColorScheme`, and `src/features/messages/MessagesView.tsx`).

## Global Constraints

- Follow all UI rules in [AGENTS.md](../../../AGENTS.md): Mantine components only, no raw HTML tags, no inline `style={{}}`, no `bd`/`bdrs`, semantic color tokens only, CSS in `*.module.css` using `rem()` / Mantine tokens / `@mixin dark`.
- Use `@test-utils` (`render`, `screen`, `userEvent`) for component tests; for real SSR + hydration tests, pair `renderToString` with `hydrateRoot` (`onRecoverableError` spy) inside Vitest.
- Preserve offline build resilience (`yarn build` succeeds without `.env.local`).
- Never commit without explicit user approval.
- Keep `scripts/check-ui-rules.mjs` unchanged (no brittle regex rules for color-scheme JSX).

## Review Focus

1. **Returning user with `localStorage['mantine-color-scheme-value'] === 'dark'`**: SSR renders under `defaultColorScheme="auto"` while client synchronously initializes `colorScheme='dark'` from `localStorage`; hydration MUST produce zero recoverable errors and display the Sun icon immediately with zero empty-frame flash.
2. **First-time visitor with `colorScheme === 'auto'` and OS Dark Mode (`prefers-color-scheme: dark`)**: Hydration MUST produce zero recoverable errors, the Sun icon MUST be visible via CSS immediately, post-mount tooltip MUST read `"Chuyển giao diện sáng"`, and clicking MUST switch to light mode.
3. **User with `localStorage['mantine-color-scheme-value'] === 'light'` while OS is Dark Mode**: Hydration MUST produce zero recoverable errors, Moon icon MUST be visible via CSS, and post-mount tooltip MUST read `"Chuyển giao diện tối"`.
4. **`MessagesView` cross-midnight / client clock skew during hydration**: Server renders with `initialTodayDateStr="17/12/2026"` while client clock is `2026-12-18T00:00:05+07:00`; hydration MUST produce zero recoverable errors and preserve the server-rendered time format on initial pass.
5. **`MessagesView` rendered without `initialTodayDateStr` (existing unit tests or direct mounts)**: Must not call `new Date()` synchronously during SSR/initial render; must stay hydration-safe and populate today's date in `useEffect` after mount.

---

### Task 1: Extract `ColorSchemeToggle` with CSS Dual Icons & Integrate into `AppLayout`

**Skills & Subagents:**
- Skills: `test-driven-development`, `vercel-react-best-practices` (minimizing client re-render scope by isolating `useMounted` in a leaf component)
- Subagent tier: `inherit` (multi-file UI + CSS Module + hydration test)

**Files:**
- Create: `src/components/Layout/ColorSchemeToggle.module.css`
- Create: `src/components/Layout/ColorSchemeToggle.tsx`
- Create: `src/components/Layout/ColorSchemeToggle.test.tsx`
- Modify: `src/components/Layout/AppLayout.tsx:15-36,96-108,172-183`
- Modify: `src/components/Layout/AppLayout.test.tsx`

**Interfaces:**
- Consumes: `@mantine/core` (`ActionIcon`, `Tooltip`, `useComputedColorScheme`, `useMantineColorScheme`), `@mantine/hooks` (`useMounted`), `@tabler/icons-react` (`IconMoon`, `IconSun`).
- Produces:
  - `export function ColorSchemeToggle(): JSX.Element` in `src/components/Layout/ColorSchemeToggle.tsx`
  - CSS classes `.sunIcon` and `.moonIcon` in `src/components/Layout/ColorSchemeToggle.module.css`

- [ ] **Step 1: Write failing SSR + Hydration & behavior tests in `src/components/Layout/ColorSchemeToggle.test.tsx`**

Create `src/components/Layout/ColorSchemeToggle.test.tsx` covering:
1. `hydrates without mismatch when localStorage stores dark color scheme`:
   - Render SSR HTML with `renderToString` inside `<MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} defaultColorScheme="auto" colorSchemeManager={ssrManager}>` where `ssrManager.get` returns `'auto'` (simulating `typeof window === 'undefined'`).
   - Set `window.localStorage.setItem('mantine-color-scheme-value', 'dark')`.
   - Mount HTML into a container and call `hydrateRoot` inside `act()` with default `MantineProvider` (`defaultColorScheme="auto"`) and `onRecoverableError = vi.fn()`.
   - Assert `expect(onRecoverableError).not.toHaveBeenCalled()`.
   - Assert both `.tabler-icon-sun` and `.tabler-icon-moon` exist in the button with `aria-hidden="true"`.
   - Assert hovering/inspecting post-mount tooltip label resolves to `'Chuyển giao diện sáng'`.
2. `hydrates without mismatch and resolves dark tooltip when colorScheme is auto and OS prefers dark`:
   - Mock `window.matchMedia` for `(prefers-color-scheme: dark)` returning `matches: true`.
   - Run the same SSR -> `hydrateRoot` check with empty `localStorage`.
   - Assert `onRecoverableError` is not called.
   - Hover the button (`aria-label="Đổi chế độ màu sáng tối"`) and assert `'Chuyển giao diện sáng'` appears; click the button and assert `window.localStorage.getItem('mantine-color-scheme-value') === 'light'`.
3. `hydrates without mismatch and resolves light tooltip when localStorage is light while OS prefers dark`:
   - Mock `window.matchMedia` to `matches: true`, set `localStorage` to `'light'`.
   - Assert `onRecoverableError` is not called, post-mount tooltip shows `'Chuyển giao diện tối'`, and clicking switches `localStorage` to `'dark'`.

- [ ] **Step 2: Run the new test to verify it fails**

Run:
```bash
yarn vitest src/components/Layout/ColorSchemeToggle.test.tsx
```
Expected: FAIL (`Cannot find module './ColorSchemeToggle'`).

- [ ] **Step 3: Create `src/components/Layout/ColorSchemeToggle.module.css`**

Define `.sunIcon` (hidden by default, `display: block` inside `@mixin dark`) and `.moonIcon` (`display: block` by default, `display: none` inside `@mixin dark`).

```css
.sunIcon {
  display: none;

  @mixin dark {
    display: block;
  }
}

.moonIcon {
  display: block;

  @mixin dark {
    display: none;
  }
}
```

- [ ] **Step 4: Implement `ColorSchemeToggle` in `src/components/Layout/ColorSchemeToggle.tsx`**

Implement `'use client'` component `export function ColorSchemeToggle()`:
- Calls `const { toggleColorScheme } = useMantineColorScheme();`
- Calls `const computedColorScheme = useComputedColorScheme('light', { getInitialValueInEffect: true });`
- Calls `const mounted = useMounted();`
- Computes:
  ```ts
  const tooltipLabel = mounted
    ? computedColorScheme === 'dark'
      ? 'Chuyển giao diện sáng'
      : 'Chuyển giao diện tối'
    : 'Đổi chế độ màu sáng tối';
  ```
- Renders `<Tooltip label={tooltipLabel}>` wrapping `<ActionIcon variant="default" size="md" aria-label="Đổi chế độ màu sáng tối" onClick={() => toggleColorScheme()}>` containing BOTH:
  - `<IconSun size={17} aria-hidden="true" className={classes.sunIcon} />`
  - `<IconMoon size={17} aria-hidden="true" className={classes.moonIcon} />`

- [ ] **Step 5: Run `ColorSchemeToggle.test.tsx` to verify it passes**

Run:
```bash
yarn vitest src/components/Layout/ColorSchemeToggle.test.tsx
```
Expected: PASS (all 3 tests green, 0 `onRecoverableError` calls).

- [ ] **Step 6: Refactor `src/components/Layout/AppLayout.tsx` to use `<ColorSchemeToggle />`**

In `src/components/Layout/AppLayout.tsx`:
- Remove unused imports `IconMoon`, `IconSun`, and `useMantineColorScheme`.
- Import `{ ColorSchemeToggle } from './ColorSchemeToggle'`.
- Remove `const { colorScheme, toggleColorScheme } = useMantineColorScheme();` (line 96) and `const isDark = colorScheme === 'dark';` (line 107).
- Replace the `<Tooltip>...</Tooltip>` theme toggle block (lines 173-182) with `<ColorSchemeToggle />`.

- [ ] **Step 7: Add an `AppLayout` SSR + hydration regression test in `src/components/Layout/AppLayout.test.tsx`**

Add a test case `hydrates AppLayout without recoverable errors when localStorage has dark color scheme`:
- Render `<AppLayout profile={SAMPLE_PROFILE} unreadMessagesCount={2}><Text>Nội dung trang chính</Text></AppLayout>` with `renderToString` under SSR `colorSchemeManager` returning `'auto'`.
- Set `window.localStorage.setItem('mantine-color-scheme-value', 'dark')`.
- Hydrate with `hydrateRoot(..., { onRecoverableError })`.
- Assert `expect(onRecoverableError).not.toHaveBeenCalled()` and button `'Đổi chế độ màu sáng tối'` is present.

- [ ] **Step 8: Run layout tests and style/UI linters**

Run:
```bash
yarn vitest src/components/Layout/ColorSchemeToggle.test.tsx src/components/Layout/AppLayout.test.tsx
yarn stylelint
yarn ui:lint
```
Expected: All tests PASS; `stylelint` and `ui:lint` pass with 0 violations.

---

### Task 2: Eliminate Render-Time `new Date()` Hydration Risk in `MessagesView`

**Skills & Subagents:**
- Skills: `test-driven-development`
- Subagent tier: `inherit`

**Files:**
- Modify: `src/app/(app)/messages/page.tsx:1-37`
- Modify: `src/features/messages/MessagesView.tsx:47-115,210-250,558-566`
- Modify: `src/features/messages/MessagesView.test.tsx`

**Interfaces:**
- Consumes: `formatDateVi`, `formatTimeVi` from `@/lib/format`.
- Produces:
  - `MessagesViewProps.initialTodayDateStr?: string` (Vietnam-timezone date string `DD/MM/YYYY` computed once on server in `MessagesPage` via `formatDateVi(new Date())`).
  - Pure helper `formatMessageTime(iso: string | undefined, todayDateStr: string): string` inside `src/features/messages/MessagesView.tsx` (zero implicit `new Date()`).

- [ ] **Step 1: Write failing tests in `src/features/messages/MessagesView.test.tsx`**

Add two tests to `src/features/messages/MessagesView.test.tsx`:
1. `hydrates thread timestamps without mismatch when client clock crosses midnight relative to server initialTodayDateStr`:
   - Use a thread whose last message has `sentAt: '2026-12-17T15:30:00.000Z'` (`22:30` in `Asia/Ho_Chi_Minh` on `17/12/2026`).
   - Run `renderToString` with `initialTodayDateStr="17/12/2026"` -> assert HTML contains `'22:30'`.
   - Advance mocked system time via `vi.useFakeTimers()` + `vi.setSystemTime(new Date('2026-12-18T00:00:05+07:00'))`.
   - Call `hydrateRoot` with the exact same `initialTodayDateStr="17/12/2026"` and `onRecoverableError = vi.fn()`.
   - Assert `expect(onRecoverableError).not.toHaveBeenCalled()` (restore real timers in `finally`).
2. `formats messages from prior days as DD/MM and today messages as HH:mm using initialTodayDateStr`:
   - Render `<MessagesView ... initialTodayDateStr="17/12/2026" />` with one message on `2026-12-17T15:30:00.000Z` and one thread's last message on `2026-12-16T08:00:00.000Z`.
   - Assert `'22:30'` is shown for the same-day thread and `'16/12'` is shown for the prior-day thread.

- [ ] **Step 2: Run `MessagesView.test.tsx` to verify the new tests fail**

Run:
```bash
yarn vitest src/features/messages/MessagesView.test.tsx
```
Expected: FAIL (TypeScript/prop error or hydration mismatch because `formatMessageTime` ignores `initialTodayDateStr` and calls `new Date()`).

- [ ] **Step 3: Pass `initialTodayDateStr` from `src/app/(app)/messages/page.tsx`**

In `src/app/(app)/messages/page.tsx`:
- Import `{ formatDateVi } from '@/lib/format'`.
- Compute `const initialTodayDateStr = formatDateVi(new Date());` inside `MessagesPage` and pass `initialTodayDateStr={initialTodayDateStr}` to `<MessagesView />`.

- [ ] **Step 4: Make `formatMessageTime` deterministic in `src/features/messages/MessagesView.tsx`**

In `src/features/messages/MessagesView.tsx`:
- Add `initialTodayDateStr?: string;` to `MessagesViewProps`.
- Update `formatMessageTime(iso: string | undefined, todayDateStr: string): string` so it compares `msgDateStr === todayDateStr` when `todayDateStr` is non-empty (no `new Date()` call).
- In `MessagesView`:
  - Initialize `const [todayDateStr, setTodayDateStr] = useState(initialTodayDateStr ?? '');`
  - Sync if `initialTodayDateStr` prop updates (using the same `prev` state pattern already used on lines 237-248, or only updating when `initialTodayDateStr` changes).
  - In a `useEffect`, if `!initialTodayDateStr`, set `setTodayDateStr(formatDateVi(new Date()))` post-mount so direct renders without the prop still format same-day messages cleanly without calling `new Date()` during SSR/hydration.
- Pass `todayDateStr` into `<ThreadListItem ... todayDateStr={todayDateStr} />`.

- [ ] **Step 5: Run `MessagesView.test.tsx` to verify it passes**

Run:
```bash
yarn vitest src/features/messages/MessagesView.test.tsx
```
Expected: PASS (all existing and new tests green).

---

### Task 3: Update Mantine Hydration Documentation & Run Full Verification Gate

**Skills & Subagents:**
- Skills: `verification-before-completion`, `writing-guidelines`
- Subagent tier: `flash` for doc edit, parent agent for final verification gate

**Files:**
- Modify: `docs/mantine/02-setup-forms-hooks-guide.md:73-80`

**Interfaces:**
- Consumes: verified paths from Task 1 (`src/components/Layout/ColorSchemeToggle.tsx`, `src/components/Layout/ColorSchemeToggle.module.css`).
- Produces: updated Mantine color-scheme SSR guidance in `docs/mantine/02-setup-forms-hooks-guide.md`.

- [ ] **Step 1: Update `docs/mantine/02-setup-forms-hooks-guide.md`**

Under `### Color Scheme (Light / Dark / Auto)` (lines 73-79):
- Update the reference link from `AppLayout.tsx` to ``[ColorSchemeToggle.tsx](../../src/components/Layout/ColorSchemeToggle.tsx)`` and ``[ColorSchemeToggle.module.css](../../src/components/Layout/ColorSchemeToggle.module.css)``.
- Add an explicit technical note explaining why conditional JSX on `colorScheme` or `computedColorScheme` causes hydration mismatch in Mantine v9 (synchronous `localStorage` read inside `useProviderColorScheme` during client first render), and specify the required pattern:
  - Visual Light/Dark switches: render both variants and toggle via CSS (`@mixin dark` / `@mixin light` or `lightHidden` / `darkHidden`).
  - Dynamic client-only copy (e.g. Tooltip labels): defer behind `useMounted()` + `useComputedColorScheme('light', { getInitialValueInEffect: true })` with a neutral SSR fallback string.

- [ ] **Step 2: Run full project verification suite**

Run every verification command at repo root and confirm fresh passing output:
```bash
yarn typecheck
yarn lint
yarn stylelint
yarn ui:lint
yarn format:check
yarn vitest
yarn build
```
Expected: All 7 commands exit with code `0` and zero errors.

- [ ] **Step 3: Review git diff before asking user about commit**

Run:
```bash
git status
git diff --stat
```
Confirm only the planned files are modified/created, no stray files or unintended edits exist, then report results to the user and ask before committing.
