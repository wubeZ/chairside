ALTER TYPE "public"."audit_action" ADD VALUE 'two_factor_disabled';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'backup_codes_generated';--> statement-breakpoint
-- Accounts made while no email provider was set up were never confirmed, and could still turn on
-- two-factor authentication. An unconfirmed account's confirmation link signs it in without the
-- second factor, so these count as confirmed, as older accounts already do (see 0020).
UPDATE "user" SET "email_verified" = true WHERE "two_factor_enabled" AND NOT "email_verified";
