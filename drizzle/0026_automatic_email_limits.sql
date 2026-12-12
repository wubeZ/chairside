CREATE TABLE "automatic_email" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"recipient_key" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automatic_email" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "automatic_email" ADD CONSTRAINT "automatic_email_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automatic_email_company_idx" ON "automatic_email" USING btree ("company_id","sent_at");--> statement-breakpoint
CREATE INDEX "automatic_email_recipient_idx" ON "automatic_email" USING btree ("company_id","recipient_key","sent_at");--> statement-breakpoint
CREATE POLICY "automatic_email_tenant" ON "automatic_email" AS PERMISSIVE FOR ALL TO "salon_app" USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid) WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);