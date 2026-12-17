-- ============================================================================
-- Migration 001: Create PostgreSQL RDBMS Schema (17 Tables)
-- Target: PostgreSQL 14+ (Next.js App Router + Direct PostgreSQL)
-- ============================================================================

BEGIN;

-- 1. Anchor Zones (Khu vực neo ĐHQG / Hà Nội)
CREATE TABLE IF NOT EXISTS anchor_zones (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL
);

-- 2. Users (Auth + Hồ sơ sinh viên)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  university TEXT NOT NULL,
  major TEXT NOT NULL DEFAULT '',
  year_label TEXT NOT NULL DEFAULT '',
  skills TEXT[] NOT NULL DEFAULT '{}',
  bio TEXT NOT NULL DEFAULT '',
  reputation_points INTEGER NOT NULL DEFAULT 0 CHECK (reputation_points >= 0),
  verified_student BOOLEAN NOT NULL DEFAULT FALSE,
  anchor_zone_id TEXT REFERENCES anchor_zones(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. User Busy Slots (Lịch bận theo thứ & khung giờ 7..21)
CREATE TABLE IF NOT EXISTS user_busy_slots (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday TEXT NOT NULL CHECK (weekday IN ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')),
  hour_slot SMALLINT NOT NULL CHECK (hour_slot BETWEEN 7 AND 21),
  PRIMARY KEY (user_id, weekday, hour_slot)
);

-- 4. Companies (Cơ sở tuyển dụng)
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  address TEXT NOT NULL,
  district TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  trust_score NUMERIC(3, 2) NOT NULL DEFAULT 0 CHECK (trust_score >= 0 AND trust_score <= 5),
  review_count INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  map_verified BOOLEAN NOT NULL DEFAULT FALSE,
  business_license_code TEXT NULL,
  business_license_verified BOOLEAN NOT NULL DEFAULT FALSE,
  warning_flag TEXT NULL,
  video_preview JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Company Photos (Ảnh thực tế nơi làm việc)
CREATE TABLE IF NOT EXISTS company_photos (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 6. Jobs (Tin tuyển dụng)
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  created_by_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
  dedupe_key TEXT NOT NULL,
  title TEXT NOT NULL,
  hourly_wage_vnd INTEGER NOT NULL CHECK (hourly_wage_vnd >= 0),
  pay_cycle TEXT NOT NULL,
  description TEXT NOT NULL,
  has_written_contract BOOLEAN NOT NULL DEFAULT FALSE,
  deposit_required BOOLEAN NOT NULL DEFAULT FALSE,
  hold_id_card BOOLEAN NOT NULL DEFAULT FALSE,
  probation_note TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'urgent', 'expired')),
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- 7. Job Shifts (Ca làm việc theo từng tin tuyển dụng)
CREATE TABLE IF NOT EXISTS job_shifts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  days TEXT[] NOT NULL,
  start_hour SMALLINT NOT NULL CHECK (start_hour BETWEEN 0 AND 23),
  end_hour SMALLINT NOT NULL CHECK (end_hour BETWEEN 1 AND 24),
  period TEXT NOT NULL CHECK (period IN ('morning', 'afternoon', 'evening', 'weekend'))
);

-- 8. Job Edit History (Lịch sử chỉnh sửa tin tuyển dụng)
CREATE TABLE IF NOT EXISTS job_edit_history (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  edited_by_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
  note TEXT NOT NULL,
  edited_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Community Posts (Bài đánh giá, hỏi đáp, cảnh báo)
CREATE TABLE IF NOT EXISTS community_posts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  type TEXT NOT NULL CHECK (type IN ('review', 'question', 'warning')),
  company_id TEXT NULL REFERENCES companies(id) ON DELETE SET NULL,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  verified_worker BOOLEAN NOT NULL DEFAULT FALSE,
  interviewed_only BOOLEAN NOT NULL DEFAULT FALSE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  rating_salary_transparency SMALLINT NULL CHECK (rating_salary_transparency BETWEEN 1 AND 5),
  rating_environment SMALLINT NULL CHECK (rating_environment BETWEEN 1 AND 5),
  rating_schedule_flexibility SMALLINT NULL CHECK (rating_schedule_flexibility BETWEEN 1 AND 5),
  rating_benefits SMALLINT NULL CHECK (rating_benefits BETWEEN 1 AND 5),
  rating_job_quality SMALLINT NULL CHECK (rating_job_quality BETWEEN 1 AND 5),
  evidence_images TEXT[] NOT NULL DEFAULT '{}',
  helpful_count INTEGER NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Post Comments (Bình luận dưới bài viết)
CREATE TABLE IF NOT EXISTS post_comments (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Post Helpful Votes (Lượt hữu ích theo từng user)
CREATE TABLE IF NOT EXISTS post_helpful_votes (
  post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

-- 12. Chat Threads (Cuộc trò chuyện 1-1)
CREATE TABLE IF NOT EXISTS chat_threads (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  context_post_id TEXT NULL REFERENCES community_posts(id) ON DELETE SET NULL,
  context_company_id TEXT NULL REFERENCES companies(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Chat Participants (Thành viên phòng chat & trạng thái chưa đọc)
CREATE TABLE IF NOT EXISTS chat_participants (
  thread_id TEXT NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_label TEXT NOT NULL DEFAULT '',
  has_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
  unread_count INTEGER NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  last_read_at TIMESTAMPTZ NULL,
  PRIMARY KEY (thread_id, user_id)
);

-- 14. Chat Messages (Tin nhắn chi tiết)
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  thread_id TEXT NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  profile_card_snapshot JSONB NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Applications (Đơn ứng tuyển)
CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  applicant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  applicant_name TEXT NOT NULL,
  university TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  intro_note TEXT NOT NULL DEFAULT '',
  attachment_name TEXT NULL,
  attachment_url TEXT NULL,
  confirmed_terms BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'reviewing')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Application Shifts (Các ca đã chọn trong đơn ứng tuyển)
CREATE TABLE IF NOT EXISTS application_shifts (
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  shift_id TEXT NOT NULL REFERENCES job_shifts(id) ON DELETE CASCADE,
  PRIMARY KEY (application_id, shift_id)
);

-- 17. Scam Reports (Báo cáo vi phạm / lừa đảo)
CREATE TABLE IF NOT EXISTS scam_reports (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reasons TEXT[] NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Indexes for Common Query Patterns
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_jobs_company_status ON jobs(company_id, status);
CREATE INDEX IF NOT EXISTS idx_jobs_dedupe_key ON jobs(dedupe_key);
CREATE INDEX IF NOT EXISTS idx_jobs_expires_at ON jobs(expires_at);
CREATE INDEX IF NOT EXISTS idx_job_shifts_job_id ON job_shifts(job_id);
CREATE INDEX IF NOT EXISTS idx_posts_company_type ON community_posts(company_id, type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_comments_post_id ON post_comments(post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_sent ON chat_messages(thread_id, sent_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_participants_user ON chat_participants(user_id);
CREATE INDEX IF NOT EXISTS idx_applications_applicant ON applications(applicant_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_scam_reports_company ON scam_reports(company_id, created_at DESC);

COMMIT;
