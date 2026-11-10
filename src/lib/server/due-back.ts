import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { appointment, client, location } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';

export const DUE_BACK_WEEKS = [4, 6, 8, 12, 26] as const;
export type DueBackWeeks = (typeof DUE_BACK_WEEKS)[number];
const MAX_ROWS = 200;

/**
 * Clients worth inviting back: at least one completed visit, the last more than `weeks` ago,
 * and nothing booked from `now` on. Archived and deleted clients are left out. Most recently
 * lapsed first, since they're the likeliest to return.
 */
export async function listClientsDueBack(
	companyId: string,
	weeks: DueBackWeeks,
	now: Date = new Date()
) {
	const cutoff = new Date(now.getTime() - weeks * 7 * 24 * 60 * 60 * 1000);

	return withTenant(companyId, async (tx) => {
		const lastVisits = tx
			.select({
				clientId: appointment.clientId,
				lastStartsAt: sql<Date>`max(${appointment.startsAt})`.as('last_starts_at'),
				visits: sql<number>`count(*)`.mapWith(Number).as('visits')
			})
			.from(appointment)
			.where(eq(appointment.status, 'completed'))
			.groupBy(appointment.clientId)
			.as('last_visits');

		const rows = await tx
			.select({
				id: client.id,
				firstName: client.firstName,
				lastName: client.lastName,
				phone: client.phone,
				lastStartsAt: lastVisits.lastStartsAt,
				visits: lastVisits.visits
			})
			.from(client)
			.innerJoin(lastVisits, eq(lastVisits.clientId, client.id))
			.where(
				and(
					isNull(client.deletedAt),
					isNull(client.archivedAt),
					sql`${lastVisits.lastStartsAt} < ${cutoff.toISOString()}::timestamptz`,
					sql`not exists (
						select 1 from ${appointment} upcoming
						where upcoming.client_id = ${client.id}
							and upcoming.status = 'booked'
							and upcoming.starts_at >= ${now.toISOString()}::timestamptz
					)`
				)
			)
			.orderBy(desc(lastVisits.lastStartsAt), client.id)
			.limit(MAX_ROWS);

		// The time zone of each client's last visit, to show its local date.
		const zones = rows.length
			? await tx
					.selectDistinctOn([appointment.clientId], {
						clientId: appointment.clientId,
						timeZone: location.timeZone
					})
					.from(appointment)
					.innerJoin(location, eq(location.id, appointment.locationId))
					.where(
						and(
							eq(appointment.status, 'completed'),
							inArray(
								appointment.clientId,
								rows.map((row) => row.id)
							)
						)
					)
					.orderBy(appointment.clientId, desc(appointment.startsAt))
			: [];
		const zoneOf = new Map(zones.map((row) => [row.clientId, row.timeZone]));

		return rows.map((row) => ({
			...row,
			lastStartsAt: new Date(row.lastStartsAt),
			timeZone: zoneOf.get(row.id) ?? 'UTC'
		}));
	});
}
