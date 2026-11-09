ALTER TABLE "staff" ADD COLUMN "color_index" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Existing stylists get colours in the order they were added, per company.
UPDATE "staff" SET "color_index" = ranked.position % 8
FROM (
	SELECT "id", row_number() OVER (PARTITION BY "company_id" ORDER BY "created_at", "id") - 1 AS position
	FROM "staff"
) AS ranked
WHERE "staff"."id" = ranked."id";
