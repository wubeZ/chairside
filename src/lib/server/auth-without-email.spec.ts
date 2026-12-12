import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { ORIGIN } from '$app/env/private';
import { db } from './db/index';
import { user } from './db/schema';

// No email provider, as on a server that hasn't set one up yet.
vi.mock('#lib/server/email.ts', () => ({
	canSendEmail: () => false,
	senderAddress: () => undefined,
	sendEmail: async () => {}
}));

const { auth, CLIENT_IP_HEADER } = await import('./auth');

const createdEmails: string[] = [];

// Sign-up is rate limited by address, so each run uses a fresh one.
const randomIp = () =>
	Array.from({ length: 4 }, () => Math.floor(Math.random() * 254) + 1).join('.');

afterAll(async () => {
	for (const email of createdEmails) await db.delete(user).where(eq(user.email, email));
});

describe('accounts made without an email provider', () => {
	it('count as confirmed, so no confirmation link can sign them in', async () => {
		const email = `${randomUUID()}@example.test`;
		createdEmails.push(email);

		const response = await auth.handler(
			new Request(`${ORIGIN}/api/auth/sign-up/email`, {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					origin: ORIGIN,
					[CLIENT_IP_HEADER]: randomIp()
				},
				body: JSON.stringify({ name: 'Pat', email, password: 'a-long-test-password' })
			})
		);
		expect(response.status).toBe(200);

		const [row] = await db
			.select({ emailVerified: user.emailVerified })
			.from(user)
			.where(eq(user.email, email));
		expect(row?.emailVerified).toBe(true);
	});
});
