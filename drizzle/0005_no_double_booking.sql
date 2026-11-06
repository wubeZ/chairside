-- A stylist can't have overlapping appointments at any location. This is the real protection
-- against double-booking: the app's own check only exists to give a friendlier message, and
-- can't stop two requests arriving at the same moment. Its condition must match BLOCKING in
-- src/lib/server/appointments.ts.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_no_staff_overlap"
	EXCLUDE USING gist ("staff_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&)
	WHERE ("status" IN ('booked', 'completed'));
