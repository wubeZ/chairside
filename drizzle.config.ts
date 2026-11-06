import { defineConfig } from 'drizzle-kit';

// Migrations run as the database owner. The app itself connects as salon_app (DATABASE_URL).
if (!process.env.DATABASE_ADMIN_URL) throw new Error('DATABASE_ADMIN_URL is not set');

export default defineConfig({
	schema: './src/lib/server/db/schema.ts',
	dialect: 'postgresql',
	dbCredentials: { url: process.env.DATABASE_ADMIN_URL },
	verbose: true,
	strict: true
});
