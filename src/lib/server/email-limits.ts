import { createHmac } from 'node:crypto';
import { count, eq, gt, lt, sql } from 'drizzle-orm';
import { BETTER_AUTH_SECRET, EMAIL_DAILY_LIMIT } from '$app/env/private';
import { automaticEmail } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';

/**
 * Daily limits on the emails Chairside sends for a salon without anyone pressing a button:
 * reminders and calendar updates. They go to whatever address a client record holds, so without
 * limits an account could use them to flood one person, or to send in bulk, which would also get
 * the sending domain blocked. A real client gets a reminder and perhaps an update or two a day.
 */
export const RECIPIENT_DAILY_LIMIT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Rows older than this can't count towards any limit, so they're removed. */
const KEEP_MS = 2 * DAY_MS;

/** A keyed hash, so the table holds no addresses. Lowercased, so case can't dodge the limit. */
function recipientKey(email: string): string {
	return createHmac('sha256', BETTER_AUTH_SECRET).update(email.trim().toLowerCase()).digest('hex');
}

/**
 * Counts an automatic email against the company's limits, if both have room, and returns its id
 * for `releaseEmail` in case sending fails. Returns null when a limit is reached, and the email
 * shouldn't be sent.
 */
export async function takeEmail(companyId: string, email: string, now: Date = new Date()) {
	const key = recipientKey(email);
	const since = new Date(now.getTime() - DAY_MS);

	return withTenant(companyId, async (tx) => {
		// Another server sending for this company waits here, so the two can't both take the last one.
		await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${companyId}))`);
		await tx
			.delete(automaticEmail)
			.where(lt(automaticEmail.sentAt, new Date(now.getTime() - KEEP_MS)));

		const [sent] = await tx
			.select({
				company: count(),
				recipient:
					sql<number>`count(*) filter (where ${automaticEmail.recipientKey} = ${key})`.mapWith(
						Number
					)
			})
			.from(automaticEmail)
			.where(gt(automaticEmail.sentAt, since));
		if (!sent || sent.company >= EMAIL_DAILY_LIMIT || sent.recipient >= RECIPIENT_DAILY_LIMIT) {
			return null;
		}

		const [row] = await tx
			.insert(automaticEmail)
			.values({ companyId, recipientKey: key, sentAt: now })
			.returning({ id: automaticEmail.id });
		return row!.id;
	});
}

/** Gives back an email that failed to send, so a provider outage doesn't use up the limits. */
export async function releaseEmail(companyId: string, id: string) {
	await withTenant(companyId, (tx) => tx.delete(automaticEmail).where(eq(automaticEmail.id, id)));
}

/** Logs emails held back by a limit, with the company but never the addresses. */
export function logHeldBack(companyId: string, held: number, what: string) {
	if (held > 0)
		console.warn(`Daily email limit: held back ${held} ${what} for company ${companyId}`);
}
