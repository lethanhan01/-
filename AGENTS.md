# AI Agent Guidelines — Next.js 16 + Mantine UI + Supabase

These rules are mandatory for every UI, Server Component, Server Action, and database task in this repository.

## 1. Verified Project Stack (`package.json`)

- **Framework & Routing**: `next` `^16.0.0` (App Router, Turbopack), `react` `^19.2.0`, `react-dom` `^19.2.0`, `server-only` `^0.0.1`
- **Database, Auth & Validation**: `drizzle-orm` `^0.45.4`, `drizzle-kit` `^0.31.11`, `pg` `^8.23.1` (`@types/pg` `^8.23.1`), `@supabase/ssr` `^0.12.7`, `@supabase/supabase-js` `^2.120.1`, `zod` `^4.6.7`
- **UI Core, Hooks & Extensions**: `@mantine/core` `9.8.0`, `@mantine/hooks` `9.8.0`, `@mantine/form` `9.8.0`, `@mantine/dropzone` `9.8.0`, `@mantine/modals` `9.8.0`, `@mantine/notifications` `9.8.0`
- **Icons & Map**: `@tabler/icons-react` `^3.51.0`, `@openmapvn/openmapvn-gl` `^1.0.1`
- **Styling Toolchain**: `postcss-preset-mantine` `1.18.0`, `postcss-simple-vars` (`$mantine-breakpoint-xs`..`xl` in `postcss.config.cjs`), `stylelint` (`stylelint-config-standard`)
- **Build, Lint, Format & Test**: `eslint` + `eslint-config-next`, `prettier`, `vitest`, `@testing-library/react`, `yarn@4.18.1` (vendored at `.yarn/releases/yarn-4.18.1.cjs`)
- **Not pre-installed**: `@mantine/dates`, `@mantine/charts`, `@mantine/spotlight`, `@phosphor-icons/react`. Always inspect `package.json` before importing an extension package; run `yarn add` only when a feature needs it.

## 2. Architecture & Backend Guardrails (Next.js 16 + Drizzle + Supabase)

1. **Strict Server/Client Boundary**:
   - Every server module under `src/server/db/`, `src/server/dal/`, `src/server/cache/`, and `src/server/supabase/` MUST import `'server-only'` (except standalone CLI scripts like `src/server/db/seed.ts` and `src/server/db/cliClient.ts`).
   - Keep pages under `src/app/` as Server Components that authorize via `src/server/dal/auth.ts` (`requireAuth`, `requireOnboardedUser`, `getCurrentProfile`) and pass serialized props to Client Views under `src/features/`.
2. **Defense-in-Depth Auth & RLS**:
   - `src/proxy.ts` refreshes Supabase SSR session cookies and redirects unauthenticated navigation, but NEVER acts as the sole authorization boundary.
   - Every Server Action (`src/server/actions/*`), Route Handler (`src/app/api/*`), and DAL function (`src/server/dal/*`) MUST enforce authentication/ownership and validate inputs with Zod.
   - All 16 `public.*` tables have Row Level Security (RLS) enabled with zero PostgREST policies (`drizzle/0001_enable_rls.sql`), blocking direct browser PostgREST access while server-side Drizzle accesses PostgreSQL through the DAL.
3. **Dual PostgreSQL Connections**:
   - Runtime (`src/server/db/index.ts`): uses `DATABASE_URL` (Supabase Transaction Pooler, port `6543`) via `pg` (`node-postgres` `pg.Pool`, `max: 3` on Vercel Serverless / `max: 10` locally, overrideable via `DB_POOL_MAX`, unnamed parameterized queries compatible with Supavisor Transaction Pooler).
   - CLI migrations & seed (`drizzle.config.ts`, `src/server/db/cliClient.ts`): uses `DIRECT_URL` (Direct Connection / Session Pooler, port `5432`) via `pg.Pool` (`max: 1`).
4. **Offline Build Resilience**:
   - `yarn build` (`next build`) MUST succeed cleanly without `.env.local`. Never require live DB or Supabase connections at module-load time.

## 3. Official Documentation Lookup Protocol

Never guess Mantine v9 or Next.js 16 APIs. Always check:

1. **Mantine API, Props, Hooks, Form, Theme & Styles (`v9`)**: Look up `https://mantine.dev/`
   - Core components: `https://mantine.dev/core/package/` (and `/core/<component>/`)
   - Hooks: `https://mantine.dev/hooks/package/` (and `/hooks/<hook>/`)
   - Forms & validation: `https://mantine.dev/form/use-form/`
   - Next.js integration: `https://mantine.dev/guides/next/`
   - Styling, PostCSS & Styles API: `https://mantine.dev/styles/mantine-styles/`, `/styles/postcss-preset/`, `/styles/styles-api/`
   - Theming & color schemes: `https://mantine.dev/theming/theme-object/`, `/theming/color-schemes/`
2. **Prebuilt UI Blocks & Layouts**: Look up `https://ui.mantine.dev/`
   - Browse `Application UI`, `Page Sections`, and `Blog` before designing sections from scratch.
   - **Mandatory snippet adaptation**: Never paste `ui.mantine.dev` code verbatim without checking:
     - Install any missing dependencies or swap to `@tabler/icons-react`.
     - Replace any raw HTML or non-semantic tags with Mantine equivalents per Section 4.
     - Convert any raw `px` spacing/font values in CSS Modules to `rem()` / `--mantine-*` tokens and keep CSS in `*.module.css`.

## 4. Strict UI Rules (Zero-Tolerance)

1. **Maximize Mantine UI**: Use `@mantine/core` and `@mantine/hooks` first. Do not add third-party UI libraries when Mantine covers the requirement.
2. **Build custom components on Mantine primitives**: When Mantine lacks a specialized widget, compose it from Mantine elements (`Box`, `Paper`, `UnstyledButton`, `Group`, `Stack`, `Input.Wrapper`, `InputBase`, polymorphic `component="..."`, `createPolymorphicComponent`) so it inherits theme tokens, style props, and Styles API.
3. **No raw HTML elements**: Never write raw `<div>`, `<span>`, `<p>`, `<h1>`-`<h6>`, `<button>`, `<a>`, `<form>`, `<input>`, `<select>`, `<textarea>`, `<ul>`, `<ol>`, `<li>`, `<table>`, `<hr>`, `<img>`, or inline `<svg>` in JSX when Mantine provides an equivalent (`Box`/`Stack`/`Group`/`Paper`, `Text`, `Title`, `Button`/`ActionIcon`/`UnstyledButton`/`CloseButton`, `Anchor` / `Link` from `next/link`, `<Box component="form">`, `TextInput`/`Select`/`Textarea`, `List`, `Table`, `Divider`, `Image`/`Avatar`, `@tabler/icons-react`). The only exception is Next.js root document tags (`<html>`, `<head>`, `<body>`) inside `src/app/layout.tsx`.
4. **No non-semantic elements**:
   - Never attach `onClick` to `<Box>`, `<Paper>`, or `<Text>` instead of `<Button>`, `<UnstyledButton>`, or `<Anchor>`.
   - Preserve semantic landmarks via polymorphic `component` (`<Box component="main"|"section"|"article"|"nav"|"header"|"footer">` or `AppShell.*`), sequential `<Title order={1..6}>`, and `aria-label` on icon-only buttons (`ActionIcon`, `CloseButton`).
   - Rare technical DOM mount containers (e.g., `@openmapvn/openmapvn-gl` map canvas ref) must use `<Box ref={...} />` with a 1-line comment explaining why.
5. **No competing styling frameworks**: Do not install Tailwind CSS, `styled-components`, Emotion, or similar CSS-in-JS libraries.
6. **No hardcoded `px` for font sizes or spacing**: Use Mantine theme scale (`xs`–`xl`), CSS variables (`--mantine-spacing-*`, `--mantine-font-size-*`, `--mantine-radius-*`), PostCSS `rem()` / `em()`, or Mantine numeric props (auto-converted to `rem`). Never hardcode string/CSS `px` for typography, padding, margin, gap, or radius (only `1px` hairline borders inside `*.module.css` or fixed media dimensions are allowed).
7. **Semantic Colors & Tokens Only (Zero Arbitrary Colors)**:
   - Color props (`color`, `c`) MUST use the semantic roles registered in `src/theme.ts`: `brand` (primary/interactive), `success` (verified/match/positive), `warning` (caution/urgent), `danger` (scam/error/busy), `neutral` (muted metadata), and `dimmed` (secondary text on `c`).
   - NEVER use raw/physical color names (`teal`, `amber`, `red`, `gray`, `blue`, `pink`, `yellow`, `white`, `black`), numeric shade CSS variables (`--mantine-color-*-0..9`), hex codes (`#...`), `rgb()`/`rgba()`, or `hsl()`/`hsla()` in JSX or CSS (the only exception is defining base `MantineColorsTuple` and `virtualColor` inside `src/theme.ts`).
   - CSS variables for surfaces, borders, and text MUST use Mantine semantic tokens (`--mantine-color-body`, `--mantine-color-default`, `--mantine-color-default-hover`, `--mantine-color-default-border`, `--mantine-color-text`, `--mantine-color-dimmed`, `--mantine-primary-color-filled|light|contrast`, `--mantine-color-<role>-light|filled|outline`) or `--app-bg-subtle`. Do NOT invent duplicate `--app-*` color/border variables.
8. **No Inline Border, Radius-Shorthand, or `style` Props in JSX**:
   - NEVER pass CSS border shorthands to `bd="..."` (e.g., `bd="1px solid ..."`), use `bdrs="..."`, or pass `style={{...}}` in JSX.
   - Use `<Paper withBorder radius="...">` or `<Card>` for bordered surfaces, `bg="var(--app-bg-subtle)"` for nested subtle surfaces, `<Table.ScrollContainer>` for horizontal table scrolling, and `<ComponentName>.module.css` for Dropzone inner pointer-events or conditional/stateful borders (`mod={{ active, selected, focused, me }}` + `&[data-*]`).
9. **Component CSS Isolation (`*.module.css` vs `global.css`)**:
   - Place all component/page-specific classes, hover/focus-visible styles, and state selectors inside `<ComponentName>.module.css`.
   - Keep `src/styles/global.css` strictly for app-wide rules (`body`, `.app-tabular`, `.app-main-content`).

## 5. Testing & Verification

- Import `{ render, screen, userEvent }` from `@test-utils` (`test-utils/render.tsx`), never `render` directly from `@testing-library/react`.
- Keep `@mantine/core/styles.css` imported first in `src/app/layout.tsx`, followed by `@mantine/notifications/styles.css`, then `src/styles/global.css`. Import route-scoped stylesheets (`@mantine/dropzone/styles.css`, `@openmapvn/openmapvn-gl/dist/maplibre-gl.css`) inside the client modules that render those widgets so non-map/non-dropzone routes do not download unused CSS.
- Always include `<ColorSchemeScript defaultColorScheme="auto" />` and `{...mantineHtmlProps}` in `src/app/layout.tsx`, and keep `optimizePackageImports` configured in `next.config.ts`.
- After changes, run at repo root:
  - `yarn typecheck` (`tsc --noEmit`)
  - `yarn lint` (`eslint .`)
  - `yarn stylelint` (`stylelint "src/**/*.css" --cache`)
  - `yarn ui:lint` (`scripts/check-ui-rules.mjs` — enforces semantic colors/tokens, no `bd`/`bdrs`/`style={{}}`, no raw HTML, no non-semantic `onClick`)
  - `yarn format:check` (`prettier --check "src/**/*.{ts,tsx,css}"`)
  - `yarn vitest` (`vitest run`)
  - `yarn build` (`next build` — or run the full pipeline via `yarn test`)

## 6. Project Skills (`.agents/skills/`)

When working on a matching task, read the relevant `.agents/skills/<skill-name>/SKILL.md` first before implementing or reviewing:

| Task / Trigger | Skill to Read (`.agents/skills/...`) | Scope & Adaptation Notes |
|---|---|---|
| Writing, refactoring, or optimizing React/Next.js components, RSC data fetching, waterfalls, or bundle size | `vercel-react-best-practices/SKILL.md` | Full Next.js App Router, RSC, Server Actions & React rules APPLY |
| Designing reusable/compound components, fixing boolean-prop bloat, React 19 APIs | `vercel-composition-patterns/SKILL.md` | Combine with Mantine primitives (`Box`, `UnstyledButton`, `createPolymorphicComponent`) |
| Adding route or UI enter/exit animations without third-party animation libs | `vercel-react-view-transitions/SKILL.md` | Apply `<ViewTransition>` / `startViewTransition` with CSS Modules |
| UI/UX, accessibility, or design compliance review | `web-design-guidelines/SKILL.md` | Use for audits alongside Section 4 Mantine rules |
| Reviewing documentation or UI prose | `writing-guidelines/SKILL.md` | Use when editing `docs/` or long-form UI copy |

- **Deploy-only skills**: Use `deploy-to-vercel`, `vercel-cli-with-tokens`, and `vercel-optimize` only when explicitly deploying or auditing a Vercel deployment.
- **Not applicable**: Ignore `vercel-react-native-skills` (this is a Next.js web app, not React Native/Expo).
- **Precedence rule**: Section 4 (Strict Mantine-First UI Rules) always overrides generic code examples inside skills. Never copy raw HTML tags or Tailwind classes from a skill; translate React/Next.js patterns onto Mantine components and `*.module.css`.

## 7. Project Documentation

- Supabase, PostgreSQL, Auth, Storage & Vercel guide: [docs/supabase-setup.md](./docs/supabase-setup.md)
- Vietnamese Mantine lookup map, strict rule examples, setup/form/hook/testing patterns: [docs/mantine/README.md](./docs/mantine/README.md)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
