import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { ORIGIN } from '$app/env/private';
import { auth, CLIENT_IP_HEADER } from './auth';
import { db } from './db/index';
import { account, user } from './db/schema';

const createdEmails: string[] = [];

function post(path: string, body: unknown, ip: string) {
	return auth.handler(
		new Request(`${ORIGIN}/api/auth${path}`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				origin: ORIGIN,
				[CLIENT_IP_HEADER]: ip
			},
			body: JSON.stringify(body)
		})
	);
}

const randomIp = () =>
	Array.from({ length: 4 }, () => Math.floor(Math.random() * 254) + 1).join('.');

async function signUp(email: string, password: string) {
	createdEmails.push(email);
	return post('/sign-up/email', { name: 'Test', email, password }, randomIp());
}

describe('passwords', () => {
	afterAll(async () => {
		for (const email of createdEmails) await db.delete(user).where(eq(user.email, email));
	});

	it('hashes passwords with Argon2id', async () => {
		const email = `${randomUUID()}@example.test`;
		const response = await signUp(email, 'a-long-test-password');
		expect(response.status).toBe(200);

		const [row] = await db
			.select({ password: account.password })
			.from(account)
			.innerJoin(user, eq(user.id, account.userId))
			.where(eq(user.email, email));

		expect(row?.password).toMatch(/^\$argon2id\$/);
	});

	it('signs in with the right password only', async () => {
		const email = `${randomUUID()}@example.test`;
		await signUp(email, 'a-long-test-password');

		const signIn = (password: string) => post('/sign-in/email', { email, password }, randomIp());

		expect((await signIn('not-the-password')).status).toBe(401);
		// Tests have an outbox, so new accounts confirm their email address first.
		const unconfirmed = await signIn('a-long-test-password');
		expect(unconfirmed.status).toBe(403);
		expect(await unconfirmed.json()).toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });

		await db.update(user).set({ emailVerified: true }).where(eq(user.email, email));
		expect((await signIn('not-the-password')).status).toBe(401);
		expect((await signIn('a-long-test-password')).status).toBe(200);
	});

	it('rejects passwords shorter than 10 characters', async () => {
		const response = await signUp(`${randomUUID()}@example.test`, 'short');

		expect(response.status).toBe(400);
	});
});

describe('rate limiting', () => {
	const attemptSignIn = (ip: string) =>
		post('/sign-in/email', { email: 'nobody@example.test', password: 'wrong-password' }, ip);

	it('blocks repeated sign-in attempts from one address, without affecting others', async () => {
		const ip = randomIp();

		const statuses: number[] = [];
		for (let i = 0; i < 11; i++) statuses.push((await attemptSignIn(ip)).status);

		expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true);
		expect(statuses[10]).toBe(429);
		expect((await attemptSignIn(randomIp())).status).toBe(401);
	});

	it('limits password reset requests', async () => {
		const ip = randomIp();
		const request = () =>
			post('/request-password-reset', { email: 'nobody@example.test', redirectTo: '/' }, ip);

		const statuses: number[] = [];
		for (let i = 0; i < 4; i++) statuses.push((await request()).status);

		expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
		expect(statuses[3]).toBe(429);
	});
});
