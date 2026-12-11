ALTER TABLE "appointment" ADD COLUMN "reminder_emailed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "client" ADD COLUMN "email_reminders" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "reminder_email_hours" smallint;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_reminder_email_hours" CHECK (reminder_email_hours between 1 and 72);--> statement-breakpoint
-- The reminder job runs for every company, and row-level security hides each one from the app's
-- role until it sets that company. This runs as its owner and returns only the IDs of companies
-- that send reminder emails. The job then works in each one's tenant context as usual.
CREATE FUNCTION "reminder_email_companies"() RETURNS SETOF uuid
	LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
	SELECT id FROM company WHERE reminder_email_hours IS NOT NULL
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "reminder_email_companies"() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "reminder_email_companies"() TO salon_app;
