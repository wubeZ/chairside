-- New accounts confirm their email address once an email provider is set up. Accounts made
-- before that had no way to, so they count as confirmed and can keep signing in.
UPDATE "user" SET "email_verified" = true WHERE "email_verified" = false;
