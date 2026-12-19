CREATE INDEX IF NOT EXISTS "companies_lat_lng_idx" ON "companies" USING btree ("lat","lng");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "job_listings_expires_updated_idx" ON "job_listings" USING btree ("expires_at","updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "job_listings_company_expires_updated_idx" ON "job_listings" USING btree ("company_id","expires_at","updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "community_posts_created_at_idx" ON "community_posts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "post_helpful_votes_user_post_idx" ON "post_helpful_votes" USING btree ("user_id","post_id");
