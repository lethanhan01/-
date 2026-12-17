# Hướng dẫn áp dụng & tra cứu Mantine UI (Next.js 16)

Thư mục này quy định chuẩn phát triển UI cho dự án dựa trên **Mantine v9** (`9.8.0`) kết hợp **Next.js 16 App Router** và chỉ dẫn cách tra cứu chính xác trên [`https://mantine.dev/`](https://mantine.dev/) cùng [`https://ui.mantine.dev/`](https://ui.mantine.dev/).

## 1. Stack & Cấu trúc hiện có

| Thành phần | Giá trị / Vai trò thực tế |
|---|---|
| UI Core & Hooks | `@mantine/core` `9.8.0`, `@mantine/hooks` `9.8.0` ([package.json](../../package.json)) |
| Framework & Router | `next` `^16.0.0` (App Router), `react` `^19.2.0` ([next.config.ts](../../next.config.ts)) |
| Root Layout, Providers & Theme | [src/app/layout.tsx](../../src/app/layout.tsx), [src/components/Providers/AppProviders.tsx](../../src/components/Providers/AppProviders.tsx), [src/theme.ts](../../src/theme.ts) |
| PostCSS & CSS Lint | [postcss.config.cjs](../../postcss.config.cjs) (`postcss-preset-mantine` + `$mantine-breakpoint-*`), [.stylelintrc.json](../../.stylelintrc.json) |
| Test Utilities | [test-utils/render.tsx](../../test-utils/render.tsx), [vitest.setup.mjs](../../vitest.setup.mjs), [vitest.config.ts](../../vitest.config.ts) |
| Toolchain | `eslint` (`eslint-config-next`), `prettier`, `stylelint`, `vitest`, `yarn@4.18.1` |

## 2. Bản đồ tra cứu chính thức (`mantine.dev` & `ui.mantine.dev`)

Không đoán API hoặc dùng cú pháp cũ của Mantine v6/v7/v8. Trước khi code UI, tra cứu đúng nguồn theo nhu cầu:

### A. Tra cứu API, Props, Hooks, Form & Styling (`https://mantine.dev/`)

| Nhu cầu | Đường dẫn tra cứu trên `mantine.dev` | Ghi chú cho dự án |
|---|---|---|
| Tất cả UI components (`@mantine/core`) | `https://mantine.dev/core/package/` (hoặc `/core/<ten-component>/`) | Kiểm tra props, accessibility, Styles API selectors |
| Tất cả hooks (`@mantine/hooks`) | `https://mantine.dev/hooks/package/` (hoặc `/hooks/<ten-hook>/`) | Luôn ưu tiên hook sẵn thay vì tự viết `useEffect` thủ công |
| Form & Validation (`@mantine/form`) | `https://mantine.dev/form/use-form/` | Dùng `mode: 'uncontrolled'`, `form.key()`, `schemaResolver` |
| Styles, PostCSS, `rem()`, `light-dark()` | `https://mantine.dev/styles/postcss-preset/` | Đã cấu hình sẵn trong [postcss.config.cjs](../../postcss.config.cjs) |
| Styles API & CSS Variables | `https://mantine.dev/styles/styles-api/`, `/styles/css-variables/` | Dùng `classNames`, `styles`, `vars`, `--mantine-*` |
| Theme & Color Scheme | `https://mantine.dev/theming/theme-object/`, `/theming/color-schemes/` | Cấu hình tập trung trong [src/theme.ts](../../src/theme.ts) |
| Extensions (`/x/`) | `https://mantine.dev/x/notifications/`, `/x/modals/`, `/x/dropzone/` | Đã cài sẵn notifications, modals, dropzone; chỉ `yarn add` khi cần thêm |
| Tích hợp Next.js App Router | `https://mantine.dev/guides/next/` | Đã cấu hình `ColorSchemeScript`, `mantineHtmlProps`, `optimizePackageImports` |

### B. Tra cứu UI Blocks dựng sẵn (`https://ui.mantine.dev/`)

Khi cần layout hoàn chỉnh (navigation, auth, dashboard, landing section), tra cứu theo nhóm tại `https://ui.mantine.dev/`:

- **Application UI**: Navbars, Headers, Footers, Inputs (floating label, password strength, currency input...), Buttons/Sliders, Cards, Stats, Tables, Overlays, Dropzones.
- **Page Sections**: Hero Headers, Features, Cookie/Announcement Banners, Pricing, FAQs, Testimonials, Contact.
- **Blog & Content**: Article cards, Grids.

#### Quy trình 4 bước bắt buộc khi dùng snippet từ `ui.mantine.dev`

1. **Kiểm tra package trong `package.json`**: Dự án đã cài sẵn `@tabler/icons-react`; nếu snippet dùng package chưa cài, hãy chạy `yarn add` hoặc chuyển sang icon tương đương từ `@tabler/icons-react`.
2. **Rà soát quy tắc UI chặt chẽ**: Thay mọi raw HTML tag hay non-semantic `onClick` bằng Mantine component theo [01-strict-rules-and-styling.md](./01-strict-rules-and-styling.md).
3. **Chuẩn hóa CSS Module**: Đảm bảo mọi đơn vị font/spacing dùng `rem()`, `light-dark()`, `$mantine-breakpoint-*`, không hardcode string/CSS `px`.
4. **Đồng bộ Theme**: Đưa các màu sắc, radius hoặc font lặp lại nhiều nơi vào [src/theme.ts](../../src/theme.ts).

## 3. Hướng dẫn áp dụng Project Skills (`.agents/skills/`)

Dự án có sẵn bộ skills tại `.agents/skills/`. Khi triển khai hoặc review code React/Next.js/UI, Agent cần đọc đúng file `SKILL.md` tương ứng trước khi làm:

| Nhu cầu / Tác vụ | Skill cần đọc (`.agents/skills/...`) | Cách áp dụng vào dự án Next.js 16 + Mantine |
|---|---|---|
| Viết, refactor, tối ưu hiệu năng React & Next.js (RSC, waterfalls, Server Actions, re-render, bundle) | [`vercel-react-best-practices`](../../.agents/skills/vercel-react-best-practices/SKILL.md) | Áp dụng đầy đủ các rule cho **Next.js App Router, RSC và React 19** |
| Thiết kế custom component tái sử dụng, compound components, tránh phình boolean props, React 19 | [`vercel-composition-patterns`](../../.agents/skills/vercel-composition-patterns/SKILL.md) | Áp dụng tư duy composition nhưng **dựng trên Mantine primitives** (`Box`, `UnstyledButton`, `createPolymorphicComponent`) |
| Thêm animation chuyển trang / chuyển trạng thái UI thuần React | [`vercel-react-view-transitions`](../../.agents/skills/vercel-react-view-transitions/SKILL.md) | Kết hợp `<ViewTransition>` / `startViewTransition` với CSS Modules (`*.module.css`) |
| Review UI/UX, accessibility, layout & interaction | [`web-design-guidelines`](../../.agents/skills/web-design-guidelines/SKILL.md) | Kết hợp kiểm tra cùng checklist của [01-strict-rules-and-styling.md](./01-strict-rules-and-styling.md) |
| Review văn phong tài liệu kỹ thuật | [`writing-guidelines`](../../.agents/skills/writing-guidelines/SKILL.md) | Dùng khi viết hoặc rà soát tài liệu trong `docs/` |

- **Nhóm chỉ dùng khi deploy Vercel**: `deploy-to-vercel`, `vercel-cli-with-tokens`, `vercel-optimize` — chỉ kích hoạt khi có tác vụ deploy/tối ưu trên Vercel.
- **Không áp dụng**: `vercel-react-native-skills` (dự án này là web Next.js + React, không phải React Native/Expo).
- **Nguyên tắc ưu tiên bắt buộc**: Quy chuẩn Mantine trong [AGENTS.md](../../AGENTS.md) và [01-strict-rules-and-styling.md](./01-strict-rules-and-styling.md) luôn có độ ưu tiên cao hơn ví dụ minh họa trong skill. Nếu skill dùng raw HTML (`<div>`, `<button>`) hoặc Tailwind để minh họa, phải chuyển đổi hoàn toàn sang Mantine components + CSS Modules (`rem()`).

## 4. Mục lục tài liệu trong dự án

1. [01-strict-rules-and-styling.md](./01-strict-rules-and-styling.md) — Quy tắc bắt buộc (Mantine-first, Semantic Colors & Tokens, cấm `bd`/`bdrs`/`style={{}}`, cấm raw HTML/non-semantic, cấm hardcode `px`) & chuẩn CSS Modules.
2. [02-setup-forms-hooks-guide.md](./02-setup-forms-hooks-guide.md) — Setup Next.js App Router (`layout.tsx`, `ColorSchemeScript`, `mantineHtmlProps`, `next.config.ts`), CSS import order, Theme (`virtualColor` + `cssVariablesResolver`), hướng dẫn `@mantine/form`, `@mantine/hooks`.
3. [03-testing-and-tooling.md](./03-testing-and-tooling.md) — Vitest với `@test-utils`, `yarn ui:lint`, và toàn bộ lệnh kiểm tra trong `package.json`.
4. [docs/supabase-setup.md](../supabase-setup.md) — Hướng dẫn thiết lập Supabase PostgreSQL, Auth, Storage, Migrations/Seed và Vercel.
5. [AGENTS.md](../../AGENTS.md) — Bộ rule ngắn gọn dành cho AI coding agents.
