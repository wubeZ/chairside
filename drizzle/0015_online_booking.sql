CREATE TYPE "public"."appointment_source" AS ENUM('staff', 'online');--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "source" "appointment_source" DEFAULT 'staff' NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "cancel_token_hash" text;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "booking_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "booking_slug" text;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "booking_min_notice_minutes" integer DEFAULT 120 NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "booking_max_days_ahead" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "booking_cancel_cutoff_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "service" ADD COLUMN "bookable_online" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "bookable_online" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "company_booking_slug_key" ON "company" USING btree ("booking_slug");--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_booking_slug_format" CHECK (booking_slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$');--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_booking_limits" CHECK (booking_min_notice_minutes between 0 and 10080 and booking_max_days_ahead between 1 and 365 and booking_cancel_cutoff_hours between 0 and 168);--> statement-breakpoint
-- Booking can only be on with an address to book at.
ALTER TABLE "company" ADD CONSTRAINT "company_booking_needs_slug" CHECK (NOT booking_enabled OR booking_slug IS NOT NULL);--> statement-breakpoint
-- The public booking page knows only the address, so it can't set a company first, and row-level
-- security hides every company from the app's role until it does. This function runs as its owner
-- and returns nothing but the ID of a company whose online booking is on at that address.
CREATE FUNCTION "public_booking_company"(p_slug text) RETURNS uuid
	LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
	SELECT id FROM company WHERE booking_slug = p_slug AND booking_enabled
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public_booking_company"(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION "public_booking_company"(text) TO salon_app;
