ALTER TABLE "appointment" ADD COLUMN "calendar_sequence" integer;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "calendar_version" text;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "calendar_pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "appointment_calendar_pending_idx" ON "appointment" USING btree ("company_id") WHERE calendar_pending;--> statement-breakpoint
-- The calendar update job runs for every company, and row-level security hides each one from the
-- app's role until it sets that company. This runs as its owner and returns only the IDs of
-- companies with an appointment whose client's calendar entry needs updating.
CREATE FUNCTION "calendar_update_companies"() RETURNS SETOF uuid
	LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
	SELECT DISTINCT company_id FROM appointment WHERE calendar_pending
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "calendar_update_companies"() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "calendar_update_companies"() TO salon_app;
