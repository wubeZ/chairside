import { sql } from 'drizzle-orm';
import { appointment, location } from '#lib/server/db/schema.ts';

/**
 * The appointment's calendar date at its own location, so each branch uses its own "today".
 * Queries that use it join `location`.
 */
export const localDate = sql`(${appointment.startsAt} at time zone ${location.timeZone})::date`;

/**
 * Appointments whose local date is from `from` to `to`, both included. No time zone is more
 * than 14 hours from UTC, so every such appointment starts between the day before `from` and
 * the day after `to` in UTC. That range lets Postgres use the index on start times, and the
 * local date then decides exactly.
 */
export function onLocalDates(from: string, to: string) {
	return sql`(${appointment.startsAt} >= (${from}::date - 1)::timestamp at time zone 'UTC'
		and ${appointment.startsAt} < (${to}::date + 2)::timestamp at time zone 'UTC'
		and ${localDate} between ${from}::date and ${to}::date)`;
}

/** Appointments on the local date at their location that `now` falls on. */
export function onLocalToday(now: Date) {
	const nowText = now.toISOString();
	return sql`(${appointment.startsAt} > ${nowText}::timestamptz - interval '1 day'
		and ${appointment.startsAt} < ${nowText}::timestamptz + interval '1 day'
		and ${localDate} = (${nowText}::timestamptz at time zone ${location.timeZone})::date)`;
}
