ALTER TABLE "profiles" DROP CONSTRAINT "profiles_anchor_zone_id_anchor_zones_id_fk";
--> statement-breakpoint
ALTER TABLE "companies" ALTER COLUMN "trust_score" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "anchor_zone_id" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "profiles" ALTER COLUMN "anchor_zone_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_anchor_zone_id_anchor_zones_id_fk" FOREIGN KEY ("anchor_zone_id") REFERENCES "public"."anchor_zones"("id") ON DELETE set null ON UPDATE no action;