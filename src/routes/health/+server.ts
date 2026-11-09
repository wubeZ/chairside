import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { describeError } from '#lib/server/errors.ts';
import type { RequestHandler } from './$types';

/** For the host's health checks. Reports whether the app can reach its database, nothing more. */
export const GET: RequestHandler = async () => {
	const headers = { 'cache-control': 'no-store' };
	try {
		await db.execute(sql`select 1`);
		return json({ status: 'ok' }, { headers });
	} catch (error) {
		console.error(`Health check failed: ${describeError(error)}`);
		return json({ status: 'unavailable' }, { status: 503, headers });
	}
};
