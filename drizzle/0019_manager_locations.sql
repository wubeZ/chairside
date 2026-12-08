ALTER TYPE "public"."membership_role" ADD VALUE 'manager';--> statement-breakpoint
CREATE TABLE "invitation_location" (
	"company_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	CONSTRAINT "invitation_location_invitation_id_location_id_pk" PRIMARY KEY("invitation_id","location_id")
);
--> statement-breakpoint
ALTER TABLE "invitation_location" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "membership_location" (
	"company_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	CONSTRAINT "membership_location_membership_id_location_id_pk" PRIMARY KEY("membership_id","location_id")
);
--> statement-breakpoint
ALTER TABLE "membership_location" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_company_id_key" UNIQUE("company_id","id");--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_company_id_key" UNIQUE("company_id","id");--> statement-breakpoint
ALTER TABLE "invitation_location" ADD CONSTRAINT "invitation_location_invitation_fk" FOREIGN KEY ("company_id","invitation_id") REFERENCES "public"."invitation"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation_location" ADD CONSTRAINT "invitation_location_location_fk" FOREIGN KEY ("company_id","location_id") REFERENCES "public"."location"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_location" ADD CONSTRAINT "membership_location_membership_fk" FOREIGN KEY ("company_id","membership_id") REFERENCES "public"."membership"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership_location" ADD CONSTRAINT "membership_location_location_fk" FOREIGN KEY ("company_id","location_id") REFERENCES "public"."location"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "invitation_location_tenant" ON "invitation_location" AS PERMISSIVE FOR ALL TO "salon_app" USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "membership_location_tenant" ON "membership_location" AS PERMISSIVE FOR ALL TO "salon_app" USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "membership_location_own_read" ON "membership_location" AS PERMISSIVE FOR SELECT TO "salon_app" USING (exists (select 1 from membership m where m.id = membership_id and m.user_id = nullif(current_setting('app.user_id', true), '')));