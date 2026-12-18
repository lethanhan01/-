# Hướng dẫn thiết lập Supabase, PostgreSQL & Vercel

Tài liệu này hướng dẫn cấu hình hoàn chỉnh Supabase (PostgreSQL, Auth, Storage), chạy Drizzle migrations/seed, kiểm tra kết nối `/api/health`, và thiết lập biến môi trường khi triển khai lên Vercel cho ứng dụng Next.js 16 Serverless.

## Mục lục

1. [Tạo project Supabase và tệp `.env.local`](#1-tạo-project-supabase-và-tệp-envlocal)
2. [Lấy API Keys của Supabase](#2-lấy-api-keys-của-supabase)
3. [Lấy đúng 2 chuỗi kết nối PostgreSQL](#3-lấy-đúng-2-chuỗi-kết-nối-postgresql)
4. [Cấu hình Supabase Auth](#4-cấu-hình-supabase-auth)
5. [Tạo 2 Storage Buckets](#5-tạo-2-storage-buckets)
6. [Chạy Database Migrations và Seed](#6-chạy-database-migrations-và-seed)
7. [Kiểm tra `/api/health` và cấu hình trên Vercel](#7-kiểm-tra-apihealth-và-cấu-hình-trên-vercel)

---

## 1. Tạo project Supabase và tệp `.env.local`

1. Đăng nhập vào [Supabase Dashboard](https://supabase.com/dashboard) và chọn **New Project**.
2. Chọn Region gần người dùng Việt Nam (khuyến nghị `ap-southeast-1` — Singapore) và đặt **Database Password** mạnh (lưu lại mật khẩu này để điền vào chuỗi kết nối PostgreSQL ở Bước 3).
3. Sao chép tệp mẫu [`.env.example`](../.env.example) thành `.env.local` ở thư mục gốc repository:

```bash
cp .env.example .env.local
```

Trên Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

> **IMPORTANT**: Không bao giờ commit `.env.local` lên Git. File này đã được khai báo trong [`.gitignore`](../.gitignore).

---

## 2. Lấy API Keys của Supabase

Vào **Project Settings -> API** (hoặc **Connect -> App Frameworks** trên giao diện mới của Supabase) và điền các biến sau vào `.env.local`:

| Biến môi trường | Phạm vi | Ghi chú |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public (Client + Server) | URL project dạng `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public (Client + Server) | Publishable key mới của Supabase (`sb_publishable_...`). Hệ thống tại [`src/lib/env.ts`](../src/lib/env.ts) vẫn hỗ trợ fallback sang `NEXT_PUBLIC_SUPABASE_ANON_KEY` nếu project dùng legacy key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Khóa quản trị dùng cho signed upload URLs, signed CV download URLs và tạo tài khoản demo khi chạy `yarn db:seed`. Tuyệt đối không gắn tiền tố `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_OPENMAPVN_API_KEY` | Public (Client) | API key bản đồ OpenMapVN (có thể để trống nếu chạy chế độ danh sách không cần tile bản đồ trả phí) |

---

## 3. Lấy đúng 2 chuỗi kết nối PostgreSQL

Vào nút **Connect** (trên thanh topbar Supabase Dashboard) -> tab **Connection string** -> chọn phương thức **URI** và lấy **đúng 2 chuỗi kết nối khác nhau**:

1. **`DATABASE_URL` — Transaction Pooler (Port `6543`)**:
   - Dùng cho **Next.js Serverless runtime** ([`src/server/db/index.ts`](../src/server/db/index.ts)).
   - Client `pg` (`node-postgres` qua `drizzle-orm/node-postgres`, `pg.Pool` với `max: 10`) chạy unnamed parameterized queries trong 1 RTT, tương thích tuyệt đối với Supabase Transaction Pooler (port `6543`), tự động loại bỏ tham số `?pgbouncer=true` của Prisma và tránh cạn kiệt kết nối trên Vercel Serverless Functions.
2. **`DIRECT_URL` — Direct Connection hoặc Session Pooler (Port `5432`)**:
   - Dùng cho **CLI migrations (`drizzle-kit migrate`)** và **seed (`yarn db:seed`)** ([`drizzle.config.ts`](../drizzle.config.ts), [`src/server/db/cliClient.ts`](../src/server/db/cliClient.ts)).
   - Port `5432` hỗ trợ đầy đủ transaction DDL dài và prepared statements cho Drizzle CLI. Nếu mạng local không hỗ trợ IPv6 (Direct Connection), chọn **Session Pooler** ở port `5432`.

Ví dụ cấu hình trong `.env.local`:

```env
DATABASE_URL=postgresql://postgres.[project-ref]:[password]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true
DIRECT_URL=postgresql://postgres.[project-ref]:[password]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
```

> **NOTE**: Nếu mật khẩu database chứa ký tự đặc biệt (`@`, `#`, `:`, `/`, `?`, `%`), hãy URL-encode mật khẩu trước khi dán vào URI.

---

## 4. Cấu hình Supabase Auth

Vào **Authentication -> Providers -> Email** và **Authentication -> URL Configuration**:

### A. Môi trường Dev / MVP (Mặc định khuyến nghị)

- Trong **Authentication -> Providers -> Email**, tắt tùy chọn **Confirm email**.
- Khi tắt **Confirm email**, sinh viên đăng ký xong ở `/register` sẽ nhận ngay session hợp lệ và được chuyển thẳng vào bước thiết lập lịch bận tại `/schedule/setup`.

### B. Môi trường Production (Khi bật Confirm email)

Nếu bật **Confirm email** để xác thực email trước khi đăng nhập:

1. Vào **Authentication -> URL Configuration**:
   - Đặt **Site URL** là domain production (ví dụ `https://<your-domain>`).
   - Thêm đầy đủ các đường dẫn sau vào **Redirect URLs**:
     - `http://localhost:3000/api/auth/callback`
     - `https://<your-domain>/api/auth/callback`
2. Cơ chế xử lý tại [`src/app/api/auth/callback/route.ts`](../src/app/api/auth/callback/route.ts) và [`src/server/dal/auth.ts`](../src/server/dal/auth.ts):
   - Route `/api/auth/callback` đổi `code` từ email xác nhận thành session cookie qua `supabase.auth.exchangeCodeForSession(code)`.
   - Gọi `getOrCreateProfile(...)` để tự động tạo (materialize) bản ghi trong bảng `public.profiles` nếu người dùng đăng nhập lần đầu, đọc metadata đăng ký (`fullName`, `university`, `major`, `yearLabel`, `phone`).
   - Tự động cấp cờ `verified_student = true` khi và chỉ khi email kết thúc bằng `.edu.vn` **và** đã có `email_confirmed_at` hợp lệ.
   - Nếu `schedule_setup_completed` là `false`, tự động điều hướng đến `/schedule/setup`; ngược lại điều hướng về `next` hợp lệ (chỉ chấp nhận đường dẫn nội bộ) hoặc `/`.

---

## 5. Tạo 2 Storage Buckets

Vào **Storage -> New bucket** và tạo đúng 2 bucket sau (khớp với [`src/server/supabase/storage.ts`](../src/server/supabase/storage.ts)):

| Tên Bucket | Quyền truy cập | Giới hạn dung lượng | Allowed MIME types | Mục đích sử dụng |
|---|---|---|---|---|
| `evidence-images` | **Public** | `5 MB` (`5242880` bytes) | `image/jpeg`, `image/png`, `image/webp` | Ảnh bằng chứng bài cộng đồng và báo cáo lừa đảo |
| `application-cvs` | **Private** | `10 MB` (`10485760` bytes) | `application/pdf`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `image/jpeg`, `image/png`, `image/webp` | Hồ sơ CV ứng tuyển (chỉ chủ sở hữu tải qua signed URL ngắn hạn tại `/api/uploads/cv-url`) |

> **IMPORTANT**: Mọi upload từ trình duyệt đều đi qua endpoint `/api/uploads/sign` để server xác thực người dùng, kiểm tra MIME/dung lượng và cấp signed upload URL gắn prefix `<userId>/<uuid>.<ext>`. Không cần mở policy ghi công khai (`INSERT`/`UPDATE`) cho vai trò `anon` trên 2 bucket này.

---

## 6. Chạy Database Migrations và Seed

Sau khi điền đủ biến môi trường trong `.env.local`, chạy lần lượt từ thư mục gốc repository:

```bash
yarn db:migrate
yarn db:seed
```

Hoặc dùng bản Yarn đi kèm repo (khi chưa kích hoạt Corepack):

```bash
node .yarn/releases/yarn-4.18.1.cjs db:migrate
node .yarn/releases/yarn-4.18.1.cjs db:seed
```

### Giải thích các bước migration và seed

1. **`yarn db:migrate`** chạy 2 SQL migrations trong thư mục [`drizzle/`](../drizzle/):
   - [`drizzle/0000_init.sql`](../drizzle/0000_init.sql): khởi tạo toàn bộ **16 bảng** dữ liệu (`anchor_zones`, `profiles`, `student_busy_blocks`, `companies`, `company_photos`, `job_listings`, `job_shifts`, `job_edit_history`, `community_posts`, `post_helpful_votes`, `post_comments`, `chat_threads`, `chat_thread_reads`, `chat_messages`, `applications`, `scam_reports`), khóa ngoại và chỉ mục.
   - [`drizzle/0001_enable_rls.sql`](../drizzle/0001_enable_rls.sql): bật **Row Level Security (RLS)** trên toàn bộ 16 bảng `public.*` với **0 policy cho PostgREST**, giúp chặn tuyệt đối truy cập trực tiếp từ trình duyệt qua Supabase REST API (`anon`/`authenticated`), trong khi Drizzle ở tầng server (kết nối PostgreSQL trực tiếp) vẫn có toàn quyền đọc/ghi qua DAL.
2. **`yarn db:seed`** chạy [`src/server/db/seed.ts`](../src/server/db/seed.ts) theo cơ chế idempotent (có thể chạy lại nhiều lần an toàn):
   - Đồng bộ dữ liệu mẫu: khu vực neo (`anchor_zones`), doanh nghiệp, tin tuyển dụng, ca làm việc, bài cộng đồng, bình luận và luồng tin nhắn.
   - Tự động tạo 2 tài khoản sinh viên demo trên Supabase Auth (khi đã cấu hình `NEXT_PUBLIC_SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY`):

| Tài khoản demo | Email | Mật khẩu | Trạng thái |
|---|---|---|---|
| Sinh viên 1 (HCMUT) | `minhanh@hcmut.edu.vn` | `123456` | `verified_student = true`, đã có lịch mẫu |
| Sinh viên 2 (UEH) | `hoangnam@ueh.edu.vn` | `123456` | `verified_student = true`, dùng test chat 2 chiều |

---

## 7. Kiểm tra `/api/health` và cấu hình trên Vercel

### Kiểm tra kết nối local

1. Khởi động ứng dụng ở chế độ phát triển:

```bash
yarn dev
```

2. Mở trình duyệt hoặc gọi `GET http://localhost:3000/api/health`:

```json
{
  "ok": true,
  "db": "connected"
}
```

- Nếu trả `{ "ok": true, "db": "unconfigured" }`: chưa cấu hình `DATABASE_URL` trong `.env.local`.
- Nếu trả HTTP `503` với `{ "ok": false, "db": "error" }`: kiểm tra lại mật khẩu, port `6543`, hoặc kết nối mạng tới Supabase Pooler.

### Cấu hình biến môi trường trên Vercel

Dự án đã có [`vercel.json`](../vercel.json) ở thư mục gốc (`framework: "nextjs"`). Khi kết nối repository trên Vercel:

1. Để **Root Directory** ở gốc repository (`.` — không còn trỏ vào `client/`).
2. Vào **Project Settings -> Environment Variables** và thêm toàn bộ biến sau cho các môi trường cần thiết (**Production**, **Preview**, **Development**):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL` (Transaction Pooler, port `6543`)
   - `DIRECT_URL` (Direct / Session Pooler, port `5432`)
   - `NEXT_PUBLIC_OPENMAPVN_API_KEY` (tùy chọn nếu bật bản đồ OpenMapVN)
3. Nếu bật **Confirm email** trên Supabase Auth, đảm bảo đã thêm `https://<your-vercel-domain>/api/auth/callback` vào **Redirect URLs** của Supabase ở Bước 4.
4. Deploy và truy cập `https://<your-vercel-domain>/api/health` để xác nhận `{ "ok": true, "db": "connected" }`.
