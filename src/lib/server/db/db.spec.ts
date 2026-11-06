import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { db } from './index';

describe('database connection', () => {
	it('runs tests against the test database, never the development one', async () => {
		const rows = await db.execute<{ name: string }>(sql`select current_database() as name`);

		expect(rows[0]?.name).toBe('salon_test');
	});
});
