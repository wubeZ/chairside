import { and, count, desc, eq, gt, inArray, not, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import {
	appointment,
	appointmentService,
	client,
	location,
	payment,
	service,
	staff
} from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { localDate, onLocalDates, onLocalToday } from '#lib/server/local-dates.ts';
import { paid } from '#lib/server/payments.ts';
import { addDays, weekDates } from '#lib/server/time.ts';

export type ReportFilter = { from: string; to: string; locationId: string | null };

const visitCount = sql<number>`count(distinct ${appointment.id})`.mapWith(Number);

const sumOf = (column: SQL.Aliased<number | null> | AnyPgColumn) =>
	sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);

export async function getReport(companyId: string, filter: ReportFilter) {
	const inPeriod = onLocalDates(filter.from, filter.to);
	const inScope = (...more: (SQL | undefined)[]) =>
		and(
			inPeriod,
			filter.locationId ? eq(appointment.locationId, filter.locationId) : undefined,
			...more
		);
	const isCompleted = eq(appointment.status, 'completed');

	return withTenant(companyId, async (tx) => {
		const statusRows = await tx
			.select({ status: appointment.status, total: count() })
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.where(inScope())
			.groupBy(appointment.status);

		const revenueRows = await tx
			.select({
				date: sql<string>`${localDate}::text`,
				amountMinor: sumOf(payment.amountMinor),
				tipMinor: sumOf(payment.tipMinor)
			})
			.from(payment)
			.innerJoin(appointment, eq(appointment.id, payment.appointmentId))
			.innerJoin(location, eq(location.id, appointment.locationId))
			.where(inScope(isCompleted))
			.groupBy(localDate);

		// Ignores the location filter: comparing locations is the point of this table.
		const locations = await tx
			.select({ id: location.id, name: location.name, isActive: location.isActive })
			.from(location)
			.orderBy(location.name, location.id);
		// These totals join payment rows directly, which is faster over long periods than `paid`.
		// An appointment paid two ways has two rows, so visits count distinct appointments.
		const locationRows = await tx
			.select({
				id: appointment.locationId,
				completed: visitCount,
				revenueMinor: sumOf(payment.amountMinor)
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.leftJoin(payment, eq(payment.appointmentId, appointment.id))
			.where(and(inPeriod, isCompleted))
			.groupBy(appointment.locationId);

		const byStylist = await tx
			.select({
				id: staff.id,
				name: staff.name,
				colorIndex: staff.colorIndex,
				completed: visitCount,
				revenueMinor: sumOf(payment.amountMinor),
				// Tips go to the stylist who did the work, so they're kept out of revenue.
				tipsMinor: sumOf(payment.tipMinor)
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.leftJoin(payment, eq(payment.appointmentId, appointment.id))
			.where(inScope(isCompleted))
			.groupBy(staff.id, staff.name, staff.colorIndex)
			.orderBy(desc(sumOf(payment.amountMinor)), staff.name);

		const topServices = await tx
			.select({
				id: service.id,
				name: service.name,
				performed: count(),
				valueMinor: sumOf(appointmentService.priceMinor)
			})
			.from(appointmentService)
			.innerJoin(appointment, eq(appointment.id, appointmentService.appointmentId))
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(service, eq(service.id, appointmentService.serviceId))
			.where(inScope(isCompleted))
			.groupBy(service.id, service.name)
			.orderBy(desc(count()), service.name)
			.limit(10);

		// New means no completed visit at any location before this period began.
		const clients = await tx
			.selectDistinct({
				id: client.id,
				isNew: sql<boolean>`not exists (
					select 1 from appointment earlier
					join location earlier_location on earlier_location.id = earlier.location_id
					where earlier.client_id = ${client.id}
						and earlier.status = 'completed'
						and (earlier.starts_at at time zone earlier_location.time_zone)::date < ${filter.from}::date
				)`
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(client, eq(client.id, appointment.clientId))
			.where(inScope(isCompleted));

		const statusCount = (status: string) =>
			statusRows.find((row) => row.status === status)?.total ?? 0;
		const revenueMinor = revenueRows.reduce((sum, row) => sum + row.amountMinor, 0);
		const tipsMinor = revenueRows.reduce((sum, row) => sum + row.tipMinor, 0);
		const completed = statusCount('completed');

		return {
			totals: {
				revenueMinor,
				tipsMinor,
				completed,
				// Rounded only for display; it's never stored or added to anything.
				averageMinor: completed > 0 ? Math.round(revenueMinor / completed) : 0,
				booked: statusCount('booked'),
				cancelled: statusCount('cancelled'),
				noShows: statusCount('no_show'),
				newClients: clients.filter((row) => row.isNew).length,
				returningClients: clients.filter((row) => !row.isNew).length
			},
			revenueByDay: revenueRows.map(({ date, amountMinor }) => ({ date, amountMinor })),
			byLocation: locations
				.map(({ id, name, isActive }) => {
					const row = locationRows.find((candidate) => candidate.id === id);
					return {
						id,
						name,
						isActive,
						completed: row?.completed ?? 0,
						revenueMinor: row?.revenueMinor ?? 0
					};
				})
				.filter((row) => row.isActive || row.completed > 0),
			byStylist,
			topServices
		};
	});
}

export type Granularity = 'day' | 'week' | 'month';

const DAILY_LIMIT = 45;
const WEEKLY_LIMIT = 200;

/**
 * Revenue per period across the whole range, including periods with none, so the chart's
 * spacing is honest. Longer ranges group by week or month to stay readable.
 */
export function revenueSeries(
	byDay: { date: string; amountMinor: number }[],
	from: string,
	to: string,
	weekStart = 1
) {
	const days: string[] = [];
	for (let date = from; date <= to; date = addDays(date, 1)) days.push(date);

	const granularity: Granularity =
		days.length <= DAILY_LIMIT ? 'day' : days.length <= WEEKLY_LIMIT ? 'week' : 'month';

	const keyFor = (date: string) => {
		if (granularity === 'day') return date;
		if (granularity === 'week') return weekDates(date, weekStart)[0] as string;
		return `${date.slice(0, 7)}-01`;
	};

	const amounts = new Map(byDay.map((row) => [row.date, row.amountMinor]));
	const buckets = new Map<string, number>();
	for (const date of days) {
		const key = keyFor(date);
		buckets.set(key, (buckets.get(key) ?? 0) + (amounts.get(date) ?? 0));
	}

	return {
		granularity,
		points: [...buckets].map(([date, amountMinor]) => ({ date, amountMinor }))
	};
}

/** Headlines and upcoming work for today, where "today" is local to each location. */
export async function getDashboard(
	companyId: string,
	locationId: string | null,
	now: Date = new Date()
) {
	const where = and(
		onLocalToday(now),
		locationId ? eq(appointment.locationId, locationId) : undefined
	);

	return withTenant(companyId, async (tx) => {
		const statusRows = await tx
			.select({ status: appointment.status, total: count() })
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.where(where)
			.groupBy(appointment.status);

		const [revenue] = await tx
			.select({ amountMinor: sumOf(payment.amountMinor) })
			.from(payment)
			.innerJoin(appointment, eq(appointment.id, payment.appointmentId))
			.innerJoin(location, eq(location.id, appointment.locationId))
			.where(where);

		// The whole day's book, in time order: what's done and what's still to come.
		const today = await tx
			.select({
				id: appointment.id,
				status: appointment.status,
				source: appointment.source,
				startsAt: appointment.startsAt,
				endsAt: appointment.endsAt,
				timeZone: location.timeZone,
				locationName: location.name,
				staffName: staff.name,
				staffColor: staff.colorIndex,
				clientFirstName: client.firstName,
				clientLastName: client.lastName,
				// Only whether there are any: the row flags them, the appointment page has the text.
				clientHasAllergies: sql<boolean>`${client.allergies} <> ''`,
				serviceNames: sql<string>`(
					select coalesce(string_agg(${service.name}, ', ' order by ${service.name}), '')
					from ${appointmentService}
					join ${service} on ${service.id} = ${appointmentService.serviceId}
					where ${appointmentService.appointmentId} = ${appointment.id}
				)`
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.innerJoin(client, eq(client.id, appointment.clientId))
			.where(and(where, inArray(appointment.status, ['booked', 'completed'])))
			.orderBy(appointment.startsAt, appointment.id)
			.limit(100);

		// A day with nothing booked shows what's next instead, such as a first online booking.
		const comingUp =
			today.length > 0
				? []
				: await tx
						.select({
							id: appointment.id,
							source: appointment.source,
							startsAt: appointment.startsAt,
							timeZone: location.timeZone,
							locationName: location.name,
							staffName: staff.name,
							staffColor: staff.colorIndex,
							clientFirstName: client.firstName,
							clientLastName: client.lastName,
							serviceNames: sql<string>`(
								select coalesce(string_agg(${service.name}, ', ' order by ${service.name}), '')
								from ${appointmentService}
								join ${service} on ${service.id} = ${appointmentService.serviceId}
								where ${appointmentService.appointmentId} = ${appointment.id}
							)`
						})
						.from(appointment)
						.innerJoin(location, eq(location.id, appointment.locationId))
						.innerJoin(staff, eq(staff.id, appointment.staffId))
						.innerJoin(client, eq(client.id, appointment.clientId))
						.where(
							and(
								gt(appointment.startsAt, now),
								not(onLocalToday(now)),
								eq(appointment.status, 'booked'),
								locationId ? eq(appointment.locationId, locationId) : undefined
							)
						)
						.orderBy(appointment.startsAt, appointment.id)
						.limit(5);

		const statusCount = (status: string) =>
			statusRows.find((row) => row.status === status)?.total ?? 0;

		return {
			revenueMinor: revenue?.amountMinor ?? 0,
			// Everything still expected or done; cancellations and no-shows aren't "today's work".
			total: statusCount('booked') + statusCount('completed'),
			// Booked and not over yet. A booking whose time has passed isn't still to come, even
			// if nobody has marked it complete.
			stillToCome: today.filter((row) => row.status === 'booked' && row.endsAt > now).length,
			completed: statusCount('completed'),
			today,
			comingUp
		};
	});
}

/** Every completed visit in a period, with what was paid, for a spreadsheet. */
export async function listCompletedVisits(companyId: string, filter: ReportFilter) {
	return withTenant(companyId, async (tx) => {
		const rows = await tx
			.select({
				id: appointment.id,
				date: sql<string>`${localDate}::text`,
				startsAt: appointment.startsAt,
				timeZone: location.timeZone,
				locationName: location.name,
				staffName: staff.name,
				clientFirstName: client.firstName,
				clientLastName: client.lastName,
				paidMinor: paid.amountMinor,
				tipMinor: paid.tipMinor,
				methods: paid.methods
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.innerJoin(client, eq(client.id, appointment.clientId))
			.leftJoinLateral(paid, sql`true`)
			.where(
				and(
					eq(appointment.status, 'completed'),
					onLocalDates(filter.from, filter.to),
					filter.locationId ? eq(appointment.locationId, filter.locationId) : undefined
				)
			)
			.orderBy(appointment.startsAt);

		const lines =
			rows.length === 0
				? []
				: await tx
						.select({
							appointmentId: appointmentService.appointmentId,
							name: service.name,
							priceMinor: appointmentService.priceMinor
						})
						.from(appointmentService)
						.innerJoin(service, eq(service.id, appointmentService.serviceId))
						.where(
							inArray(
								appointmentService.appointmentId,
								rows.map((row) => row.id)
							)
						)
						.orderBy(service.name, service.id);

		return rows.map((row) => {
			const own = lines.filter((line) => line.appointmentId === row.id);
			return {
				...row,
				services: own.map((line) => line.name),
				bookedMinor: own.reduce((sum, line) => sum + line.priceMinor, 0)
			};
		});
	});
}

/**
 * Adds each stylist's average per completed visit and share of the period's revenue. Both are
 * rounded only for display: the average to a whole minor unit, the share as a fraction.
 */
export function withStylistRatios<T extends { completed: number; revenueMinor: number }>(
	rows: T[],
	totalRevenueMinor: number
) {
	return rows.map((row) => ({
		...row,
		averageMinor: row.completed > 0 ? Math.round(row.revenueMinor / row.completed) : 0,
		share: totalRevenueMinor > 0 ? row.revenueMinor / totalRevenueMinor : 0
	}));
}
