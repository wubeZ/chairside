import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from './index';
import { isRetryable, withUser } from './tenant';

describe('database connection', () => {
	it('runs tests against the test database, never the development one', async () => {
		const rows = await db.execute<{ name: string }>(sql`select current_database() as name`);

		expect(rows[0]?.name).toBe('salon_test');
	});
});

describe('transaction retries', () => {
	const deadlock = Object.assign(new Error('Failed query'), {
		cause: { code: '40P01' }
	});

	it('treats deadlocks and serialization failures as retryable, and nothing else', () => {
		expect(isRetryable(deadlock)).toBe(true);
		expect(isRetryable({ cause: { code: '40001' } })).toBe(true);
		expect(isRetryable({ cause: { code: '23P01' } })).toBe(false);
		expect(isRetryable(new Error('boom'))).toBe(false);
	});

	it('runs a deadlocked transaction again, but gives up after three attempts', async () => {
		let attempts = 0;
		const result = await withUser(randomUUID(), async () => {
			attempts += 1;
			if (attempts === 1) throw deadlock;
			return 'done';
		});
		expect(result).toBe('done');
		expect(attempts).toBe(2);

		attempts = 0;
		await expect(
			withUser(randomUUID(), async () => {
				attempts += 1;
				throw deadlock;
			})
		).rejects.toBe(deadlock);
		expect(attempts).toBe(3);
	});

	it('does not retry other errors', async () => {
		let attempts = 0;
		await expect(
			withUser(randomUUID(), async () => {
				attempts += 1;
				throw new Error('boom');
			})
		).rejects.toThrow('boom');
		expect(attempts).toBe(1);
	});
});
