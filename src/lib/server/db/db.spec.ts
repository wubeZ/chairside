import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from './index';

describe('database connection', () => {
	it('runs a query against Postgres', async () => {
		const rows = await db.execute<{ ok: number }>(sql`select 1 as ok`);

		expect(rows[0]?.ok).toBe(1);
	});
});
