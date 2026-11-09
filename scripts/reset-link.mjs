#!/usr/bin/env node
/**
 * Prints a one-time password reset link for someone, to send them by hand while Chairside has
 * no email provider. It works exactly like the link a reset email would contain: it expires
 * after an hour, works once, and signs the person out everywhere when used.
 *
 * Only people with access to the server and its database can run this.
 *
 * Usage: npm run reset-link -- person@example.com
 */
import { randomBytes, randomUUID } from 'node:crypto';
import postgres from 'postgres';

const LIFETIME_MS = 60 * 60 * 1000;

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
	console.error('Usage: npm run reset-link -- person@example.com');
	process.exit(2);
}

const url = process.env.DATABASE_ADMIN_URL;
const origin = process.env.ORIGIN;
if (!url || !origin) {
	console.error('DATABASE_ADMIN_URL and ORIGIN must be set');
	process.exit(2);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });

try {
	const [person] = await sql`select id from "user" where email = ${email}`;
	if (!person) {
		console.error(`No account uses ${email}`);
		process.exitCode = 1;
	} else {
		// The same shape Better Auth stores when someone asks for a reset by email.
		const token = randomBytes(18).toString('base64url');
		await sql`
			insert into verification (id, identifier, value, expires_at)
			values (${randomUUID()}, ${`reset-password:${token}`}, ${person.id}, ${new Date(Date.now() + LIFETIME_MS)})
		`;
		console.log(`${origin}/reset-password?token=${token}`);
	}
} finally {
	await sql.end();
}
