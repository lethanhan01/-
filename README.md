# PartTime Tin Cậy — Nền tảng việc làm thêm minh bạch cho Sinh viên

Ứng dụng web full-stack **Next.js 16 (App Router, Serverless)** kết hợp **Mantine UI v9**, **Drizzle ORM**, và **Supabase (PostgreSQL, Auth, Storage)** giúp sinh viên tìm việc làm bán thời gian an toàn, khớp lịch học, trao đổi cộng đồng và gửi hồ sơ trực tuyến.

## Kiến trúc hệ thống

- **Frontend & SSR**: Next.js 16 App Router (`src/app/`), React 19, Mantine UI `9.8.0`, `@openmapvn/openmapvn-gl`.
- **Backend Serverless**: Server Components, Server Actions (`src/server/actions/`), Route Handlers (`src/app/api/`), và Data Access Layer (`src/server/dal/`).
- **Database & Security**: PostgreSQL trên Supabase quản lý schema qua Drizzle ORM (`src/server/db/schema.ts`, `drizzle/`). Toàn bộ 16 bảng `public.*` bật Row Level Security (RLS) chặn truy cập PostgREST trực tiếp; mọi truy vấn đi qua DAL phía server với `DATABASE_URL` (Transaction Pooler, port `6543`, `prepare: false`) và migration/seed dùng `DIRECT_URL` (port `5432`).
- **Auth & Storage**: `@supabase/ssr` cookie session + `src/proxy.ts`, 2 bucket Supabase Storage (`evidence-images` public, `application-cvs` private với signed upload/download URL).

## Khởi chạy nhanh (Quickstart)

Yêu cầu: Node.js `24.x` (xem [`.node-version`](./.node-version)).

1. Cài đặt dependencies:

```bash
yarn install
```

Hoặc dùng bản Yarn đi kèm repo:

```bash
node .yarn/releases/yarn-4.18.1.cjs install
```

2. Tạo tệp biến môi trường từ mẫu và điền thông tin Supabase (xem chi tiết tại [docs/supabase-setup.md](./docs/supabase-setup.md)):

```bash
cp .env.example .env.local
```

3. Chạy database migrations và seed dữ liệu mẫu:

```bash
yarn db:migrate
yarn db:seed
```

4. Khởi động máy chủ phát triển:

```bash
yarn dev
```

5. Chạy toàn bộ bộ kiểm tra (typecheck, ESLint, Stylelint, UI rules lint, Vitest, production build):

```bash
yarn test
```

## Tài khoản demo (sau khi chạy `yarn db:seed`)

| Vai trò             | Email                      | Mật khẩu |
| ------------------- | -------------------------- | -------- |
| Sinh viên 1 (HCMUT) | `minhanh@hcmut.edu.vn`     | `123456` |
| Sinh viên 2 (UEH)   | `hoangnam@ueh.edu.vn`      | `123456` |
| Sinh viên 3 (HUST)  | `nguyenhuybn253@gmail.com` | `123456` |

## Tài liệu dự án

- Thiết lập Supabase (PostgreSQL, Auth, Storage, Seed & Vercel): [docs/supabase-setup.md](./docs/supabase-setup.md)
- Quy tắc bắt buộc cho AI Agent: [AGENTS.md](./AGENTS.md)
- Tổng quan & bản đồ tra cứu Mantine UI: [docs/mantine/README.md](./docs/mantine/README.md)
- Quy tắc UI chặt chẽ & Styling: [docs/mantine/01-strict-rules-and-styling.md](./docs/mantine/01-strict-rules-and-styling.md)
- Setup, Forms & Hooks: [docs/mantine/02-setup-forms-hooks-guide.md](./docs/mantine/02-setup-forms-hooks-guide.md)
- Testing & Toolchain: [docs/mantine/03-testing-and-tooling.md](./docs/mantine/03-testing-and-tooling.md)

Tài liệu UI chính thức bắt buộc tham khảo khi phát triển:

- [Mantine v9 Documentation](https://mantine.dev/)
- [Mantine UI Blocks](https://ui.mantine.dev/)
