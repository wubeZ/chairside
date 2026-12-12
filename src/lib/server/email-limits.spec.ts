import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCompany } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { automaticEmail, company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { RECIPIENT_DAILY_LIMIT, releaseEmail, takeEmail } from './email-limits';

// A small company limit, so the test doesn't send hundreds.
vi.mock('$app/env/private', async (original) => ({
	...(await original<object>()),
	EMAIL_DAILY_LIMIT: 8
}));

const NOW = new Date('2030-01-08T10:00:00Z');
const hoursLater = (hours: number) => new Date(NOW.getTime() + hours * 60 * 60 * 1000);

const companyIds: string[] = [];
const userIds: string[] = [];

async function newCompany() {
	const ownerId = randomUUID();
	await db.insert(user).values({ id: ownerId, name: 'O', email: `${ownerId}@example.test` });
	userIds.push(ownerId);
	const id = await createCompany(ownerId, {
		name: 'Glow',
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Downtown',
		timeZone: 'UTC'
	});
	companyIds.push(id);
	return id;
}

let companyId: string;
beforeEach(async () => {
	companyId = await newCompany();
});

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

async function takeMany(times: number, email: string, now = NOW) {
	const results = [];
	for (let i = 0; i < times; i += 1) results.push(await takeEmail(companyId, email, now));
	return results;
}

describe('daily email limits', () => {
	it('lets one address get only a few automatic emails a day', async () => {
		const results = await takeMany(RECIPIENT_DAILY_LIMIT + 1, 'jane@example.test');

		expect(results.slice(0, RECIPIENT_DAILY_LIMIT).every(Boolean)).toBe(true);
		expect(results.at(-1)).toBeNull();
		// Another address isn't affected.
		expect(await takeEmail(companyId, 'sam@example.test', NOW)).not.toBeNull();
	});

	it('counts an address however its letters are written', async () => {
		await takeMany(RECIPIENT_DAILY_LIMIT, 'jane@example.test');

		expect(await takeEmail(companyId, ' Jane@Example.TEST ', NOW)).toBeNull();
	});

	it('limits what one company sends in a day, without affecting another', async () => {
		const results = [];
		for (let i = 0; i < 9; i += 1) {
			results.push(await takeEmail(companyId, `client-${i}@example.test`, NOW));
		}

		expect(results.slice(0, 8).every(Boolean)).toBe(true);
		expect(results[8]).toBeNull();
		const other = await newCompany();
		expect(await takeEmail(other, 'client-0@example.test', NOW)).not.toBeNull();
	});

	it('makes room again 24 hours later', async () => {
		await takeMany(RECIPIENT_DAILY_LIMIT, 'jane@example.test');

		expect(await takeEmail(companyId, 'jane@example.test', hoursLater(23))).toBeNull();
		expect(await takeEmail(companyId, 'jane@example.test', hoursLater(24.1))).not.toBeNull();
	});

	it('gives back an email that failed to send', async () => {
		const taken = await takeMany(RECIPIENT_DAILY_LIMIT, 'jane@example.test');
		await releaseEmail(companyId, taken[0]!);

		expect(await takeEmail(companyId, 'jane@example.test', NOW)).not.toBeNull();
	});

	it('keeps no addresses, and nothing older than two days', async () => {
		await takeEmail(companyId, 'jane@example.test', NOW);
		await takeEmail(companyId, 'sam@example.test', hoursLater(49));

		const rows = await withTenant(companyId, (tx) => tx.select().from(automaticEmail));
		expect(rows).toHaveLength(1);
		expect(JSON.stringify(rows)).not.toContain('example.test');
	});
});
