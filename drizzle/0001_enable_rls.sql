-- Enable Row Level Security on all 16 public tables with zero PostgREST policies
-- so direct anon/authenticated PostgREST access is denied by default while
-- server-side Drizzle (direct Postgres connection) retains full access.

ALTER TABLE public."anchor_zones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."student_busy_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."companies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."company_photos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."job_listings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."job_shifts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."job_edit_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."community_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."post_helpful_votes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."post_comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."chat_threads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."chat_thread_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."chat_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."applications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public."scam_reports" ENABLE ROW LEVEL SECURITY;
