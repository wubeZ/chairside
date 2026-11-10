import { sql } from 'drizzle-orm';
import { db } from './index';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const MAX_ATTEMPTS = 3;

/**
 * Postgres cancels one side of a deadlock (40P01) or serialization failure (40001) and expects
 * it to be retried. It happens when simultaneous inserts check the same exclusion constraint,
 * such as two bookings for one stylist and time. The cancelled transaction rolled back, so
 * running it again is safe; on the retry the constraint reports a normal conflict.
 */
export function isRetryable(error: unknown): boolean {
	const code = (error as { cause?: { code?: unknown } })?.cause?.code;
	return code === '40P01' || code === '40001';
}

async function withRetry<T>(run: () => Promise<T>): Promise<T> {
	for (let attempt = 1; ; attempt += 1) {
		try {
			return await run();
		} catch (error) {
			if (attempt >= MAX_ATTEMPTS || !isRetryable(error)) throw error;
		}
	}
}

/**
 * Runs `fn` in a transaction scoped to one company. Row-level security uses this setting,
 * so all access to tenant-owned tables must go through here. `set_config(..., true)` only
 * lasts for the transaction, so it cannot leak to other requests sharing the connection.
 */
export function withTenant<T>(companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
	return withRetry(() =>
		db.transaction(async (tx) => {
			await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
			return fn(tx);
		})
	);
}

/**
 * Runs `fn` with only a user context, which lets a request read that user's own membership
 * before the company is known. It gives no access to any other tenant-owned data.
 */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
	return withRetry(() =>
		db.transaction(async (tx) => {
			await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
			return fn(tx);
		})
	);
}
