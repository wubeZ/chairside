import { sql } from 'drizzle-orm';
import { db } from './index';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Runs `fn` in a transaction scoped to one company. Row-level security uses this setting,
 * so all access to tenant-owned tables must go through here. `set_config(..., true)` only
 * lasts for the transaction, so it cannot leak to other requests sharing the connection.
 */
export function withTenant<T>(companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
	return db.transaction(async (tx) => {
		await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
		return fn(tx);
	});
}

/**
 * Runs `fn` with only a user context, which lets a request read that user's own membership
 * before the company is known. It gives no access to any other tenant-owned data.
 */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
	return db.transaction(async (tx) => {
		await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
		return fn(tx);
	});
}
