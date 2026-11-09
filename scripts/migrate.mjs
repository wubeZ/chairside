#!/usr/bin/env node
/**
 * Applies database migrations as the database owner. The Docker image runs this before starting
 * the app, so each deploy updates the database first. Migrations already applied are skipped,
 * so it's safe to run on every start.
 *
 * Needs DATABASE_ADMIN_URL. Without it, this does nothing, for hosts that run migrations as a
 * separate release step instead.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const url = process.env.DATABASE_ADMIN_URL;
if (!url) {
	console.log('DATABASE_ADMIN_URL is not set, so migrations were skipped.');
	process.exit(0);
}

const client = postgres(url, { max: 1, onnotice: () => {} });
try {
	await migrate(drizzle(client), { migrationsFolder: './drizzle' });
	console.log('Database migrations are up to date.');
} finally {
	await client.end();
}
