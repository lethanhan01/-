ALTER TABLE "profiles" ADD COLUMN "anchor_label" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "anchor_lat" double precision;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "anchor_lng" double precision;--> statement-breakpoint
UPDATE "profiles" p
SET "anchor_label" = az."label", "anchor_lat" = az."lat", "anchor_lng" = az."lng"
FROM "anchor_zones" az
WHERE p."anchor_zone_id" = az."id";--> statement-breakpoint
ALTER TABLE "profiles" DROP CONSTRAINT IF EXISTS "profiles_anchor_zone_id_anchor_zones_id_fk";--> statement-breakpoint
ALTER TABLE "profiles" DROP COLUMN "anchor_zone_id";--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_anchor_point_consistency_check" CHECK (("anchor_label" IS NULL AND "anchor_lat" IS NULL AND "anchor_lng" IS NULL) OR ("anchor_label" IS NOT NULL AND length(btrim("anchor_label")) > 0 AND "anchor_lat" IS NOT NULL AND "anchor_lat" >= -90 AND "anchor_lat" <= 90 AND "anchor_lng" IS NOT NULL AND "anchor_lng" >= -180 AND "anchor_lng" <= 180));
