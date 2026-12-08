ALTER TYPE "public"."membership_role" ADD VALUE 'stylist';--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "role" "membership_role" DEFAULT 'admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "staff_id" uuid;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN "staff_id" uuid;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_staff_fk" FOREIGN KEY ("company_id","staff_id") REFERENCES "public"."staff"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_staff_fk" FOREIGN KEY ("company_id","staff_id") REFERENCES "public"."staff"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "membership_staff_idx" ON "membership" USING btree ("staff_id");--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_stylist_staff" CHECK ((role::text = 'stylist') = (staff_id is not null));--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_not_owner" CHECK (role::text <> 'owner');--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_stylist_staff" CHECK ((role::text = 'stylist') = (staff_id is not null));