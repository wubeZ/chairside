-- The audit log is append-only for the app. Cascades from deleting a whole company still work,
-- because referential actions don't run with the app role's privileges.
REVOKE UPDATE, DELETE ON "audit_event" FROM salon_app;
--> statement-breakpoint
-- Lets client search ignore accents, so "Jose" finds "José".
CREATE EXTENSION IF NOT EXISTS unaccent;
