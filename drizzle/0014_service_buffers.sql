-- Buffer time after a service, such as cleanup after colour, during which the stylist stays
-- blocked. Existing appointments get no buffer, so their times don't change.
ALTER TABLE "service" ADD COLUMN "buffer_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "service" ADD CONSTRAINT "service_buffer_range" CHECK (buffer_minutes between 0 and 120);--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "buffer_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_buffer_range" CHECK (buffer_minutes between 0 and 120);--> statement-breakpoint
-- When the stylist is free again. Filled for existing rows before it becomes required.
ALTER TABLE "appointment" ADD COLUMN "blocked_until" timestamp with time zone;--> statement-breakpoint
UPDATE "appointment" SET "blocked_until" = "ends_at";--> statement-breakpoint
ALTER TABLE "appointment" ALTER COLUMN "blocked_until" SET NOT NULL;--> statement-breakpoint
-- A trigger keeps blocked_until in step with ends_at and the buffer on every insert and update,
-- so nothing that writes appointments can get it wrong. A generated column can't do this:
-- adding an interval to a timestamptz isn't immutable.
CREATE FUNCTION "appointment_set_blocked_until"() RETURNS trigger
	LANGUAGE plpgsql AS $$
BEGIN
	NEW.blocked_until := NEW.ends_at + make_interval(mins => NEW.buffer_minutes);
	RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "appointment_blocked_until"
	BEFORE INSERT OR UPDATE ON "appointment"
	FOR EACH ROW EXECUTE FUNCTION "appointment_set_blocked_until"();--> statement-breakpoint
-- The double-booking rule now covers the buffer. Its condition still matches BLOCKING in
-- src/lib/server/appointments.ts.
ALTER TABLE "appointment" DROP CONSTRAINT "appointment_no_staff_overlap";--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_no_staff_overlap"
	EXCLUDE USING gist ("staff_id" WITH =, tstzrange("starts_at", "blocked_until") WITH &&)
	WHERE ("status" IN ('booked', 'completed'));
