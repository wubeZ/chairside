import { and, asc, eq, gt, inArray, lt, not, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import {
	appointment,
	company,
	location,
	service,
	staff,
	staffLocationHours,
	staffService,
	staffTimeOff
} from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';
import { freeTimes, type Candidate, type FreeTime } from '#lib/server/free-times.ts';
import { dayBounds } from '#lib/server/time.ts';

export type BookingSettingsInput = {
	enabled: boolean;
	slug: string | null;
	minNoticeMinutes: number;
	maxDaysAhead: number;
	cancelCutoffHours: number;
	/** The services and stylists clients can choose online. Everything else is hidden there. */
	serviceIds: string[];
	staffIds: string[];
};

export async function getBookingSettings(companyId: string) {
	return withTenant(companyId, async (tx) => {
		const [settings] = await tx
			.select({
				name: company.name,
				enabled: company.bookingEnabled,
				slug: company.bookingSlug,
				minNoticeMinutes: company.bookingMinNoticeMinutes,
				maxDaysAhead: company.bookingMaxDaysAhead,
				cancelCutoffHours: company.bookingCancelCutoffHours
			})
			.from(company);
		const services = await tx
			.select({
				id: service.id,
				name: service.name,
				category: service.category,
				bookableOnline: service.bookableOnline
			})
			.from(service)
			.where(eq(service.isActive, true))
			.orderBy(asc(service.category), asc(service.name), asc(service.id));
		const stylists = await tx
			.select({ id: staff.id, name: staff.name, bookableOnline: staff.bookableOnline })
			.from(staff)
			.where(eq(staff.isActive, true))
			.orderBy(asc(staff.name), asc(staff.id));
		if (!settings) throw new Error('Company not found for an existing membership');
		return { ...settings, services, stylists };
	});
}

/** Postgres error 23505 on the booking address: another company already has it. */
function isSlugTaken(error: unknown): boolean {
	const cause = (error as { cause?: { code?: unknown; constraint_name?: unknown } })?.cause;
	return cause?.code === '23505' && cause.constraint_name === 'company_booking_slug_key';
}

export async function updateBookingSettings(
	companyId: string,
	input: BookingSettingsInput
): Promise<'saved' | 'slug_taken'> {
	try {
		await withTenant(companyId, async (tx) => {
			await tx
				.update(company)
				.set({
					bookingEnabled: input.enabled,
					bookingSlug: input.slug,
					bookingMinNoticeMinutes: input.minNoticeMinutes,
					bookingMaxDaysAhead: input.maxDaysAhead,
					bookingCancelCutoffHours: input.cancelCutoffHours
				})
				.where(eq(company.id, companyId));

			// Only active services and stylists are listed, so only they change.
			const chosen = (ids: string[], column: typeof service.id | typeof staff.id) =>
				ids.length > 0 ? inArray(column, ids) : sql`false`;
			for (const [table, ids] of [
				[service, input.serviceIds],
				[staff, input.staffIds]
			] as const) {
				await tx
					.update(table)
					.set({ bookableOnline: true })
					.where(and(eq(table.isActive, true), chosen(ids, table.id)));
				await tx
					.update(table)
					.set({ bookableOnline: false })
					.where(and(eq(table.isActive, true), not(chosen(ids, table.id))));
			}
		});
		return 'saved';
	} catch (error) {
		if (isSlugTaken(error)) return 'slug_taken';
		throw error;
	}
}

/**
 * The company taking online bookings at this address, or null. Public pages can't choose a
 * company first, so this goes through a database function that reveals only the ID.
 */
export async function findBookingCompany(slug: string): Promise<string | null> {
	const rows = await db.execute<{ id: string | null }>(
		sql`select public_booking_company(${slug}) as id`
	);
	return rows[0]?.id ?? null;
}

export type FreeTimeQuery = {
	locationId: string;
	serviceIds: string[];
	/** A chosen stylist, or null for anyone. */
	staffId: string | null;
	date: string;
};

/** What a client may choose: active, bookable online, and at an active location. */
async function bookableChoices(tx: Tx, query: FreeTimeQuery) {
	const [place] = await tx
		.select()
		.from(location)
		.where(and(eq(location.id, query.locationId), eq(location.isActive, true)));
	const serviceIds = [...new Set(query.serviceIds)];
	const services =
		serviceIds.length === 0
			? []
			: await tx
					.select()
					.from(service)
					.where(
						and(
							inArray(service.id, serviceIds),
							eq(service.isActive, true),
							eq(service.bookableOnline, true)
						)
					);
	if (!place || services.length === 0 || services.length !== serviceIds.length) return null;
	return { place, services };
}

/**
 * The free times on one day at a location for some services, with a stylist or anyone. Empty
 * when anything chosen can't be booked online. Also returns what the booking would take.
 */
export async function getFreeTimes(
	companyId: string,
	query: FreeTimeQuery,
	now: Date = new Date()
): Promise<{ times: FreeTime[]; durationMinutes: number; bufferMinutes: number }> {
	return withTenant(companyId, async (tx) => {
		const empty = { times: [], durationMinutes: 0, bufferMinutes: 0 };
		const [settings] = await tx.select().from(company);
		const choices = await bookableChoices(tx, query);
		if (!settings || !choices) return empty;
		const { place, services } = choices;

		const durationMinutes = services.reduce((total, row) => total + row.durationMinutes, 0);
		const bufferMinutes = Math.max(0, ...services.map((row) => row.bufferMinutes));

		// Stylists who work here, take online bookings and do every chosen service.
		const assigned = await tx
			.select({ id: staff.id, hours: staffLocationHours.hours })
			.from(staffLocationHours)
			.innerJoin(staff, eq(staff.id, staffLocationHours.staffId))
			.where(
				and(
					eq(staffLocationHours.locationId, place.id),
					eq(staff.isActive, true),
					eq(staff.bookableOnline, true),
					query.staffId ? eq(staff.id, query.staffId) : undefined
				)
			);
		const skills = assigned.length
			? await tx
					.select()
					.from(staffService)
					.where(
						inArray(
							staffService.staffId,
							assigned.map((row) => row.id)
						)
					)
			: [];
		const able = assigned.filter((person) =>
			services.every((item) =>
				skills.some((skill) => skill.staffId === person.id && skill.serviceId === item.id)
			)
		);
		if (able.length === 0) return { ...empty, durationMinutes, bufferMinutes };

		const ids = able.map((person) => person.id);
		const timeOff = await tx.select().from(staffTimeOff).where(inArray(staffTimeOff.staffId, ids));
		// The day, widened by a day each side, since buffers and other locations' zones can reach in.
		const { start, end } = dayBounds(query.date, place.timeZone);
		const busy = await tx
			.select({
				staffId: appointment.staffId,
				start: appointment.startsAt,
				end: appointment.blockedUntil
			})
			.from(appointment)
			.where(
				and(
					inArray(appointment.staffId, ids),
					inArray(appointment.status, ['booked', 'completed']),
					lt(appointment.startsAt, new Date(end.getTime() + 86_400_000)),
					gt(appointment.blockedUntil, new Date(start.getTime() - 86_400_000))
				)
			);

		const candidates: Candidate[] = able.map((person) => ({
			id: person.id,
			hours: person.hours,
			timeOff: timeOff.filter((entry) => entry.staffId === person.id),
			busy: busy.filter((slot) => slot.staffId === person.id)
		}));

		return {
			times: freeTimes({
				date: query.date,
				zone: place.timeZone,
				locationHours: place.openingHours,
				candidates,
				durationMinutes,
				bufferMinutes,
				now,
				minNoticeMinutes: settings.bookingMinNoticeMinutes,
				maxDaysAhead: settings.bookingMaxDaysAhead
			}),
			durationMinutes,
			bufferMinutes
		};
	});
}
