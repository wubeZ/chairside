ALTER TABLE "payment" DROP CONSTRAINT "payment_appointment_key";--> statement-breakpoint
ALTER TABLE "payment" ADD COLUMN "tip_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_appointment_method_key" UNIQUE("appointment_id","method");--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_tip_not_negative" CHECK (tip_minor >= 0);