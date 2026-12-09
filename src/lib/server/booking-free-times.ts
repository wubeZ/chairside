import { and, eq, gt, inArray, lt, ne } from 'drizzle-orm';
import type { OpeningHours } from '#lib/opening-hours.ts';
import {
	appointment,
	location,
	service,
	staff,
	staffLocationHours,
	staffTimeOff
} from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';
import { freeTimes, type Candidate } from '#lib/server/free-times.ts';
import { dayBounds, formatMinutes } from '#lib/server/time.ts';

const MS_PER_DAY = 86_400_000;

/**
 * Stylists' time off and everything that keeps them busy around one local day, at any location.
 * The day is widened by a day each side, since buffers and other locations' zones can reach in.
 * `excludeAppointmentId` leaves one appointment out, so moving it doesn't clash with itself.
 */
export async function loadCandidates(
	tx: Tx,
	people: { id: string; hours: OpeningHours | null }[],
	day: { date: string; zone: string },
	excludeAppointmentId?: string
): Promise<Candidate[]> {
	if (people.length === 0) return [];
	const ids = people.map((person) => person.id);
	const timeOff = await tx.select().from(staffTimeOff).where(inArray(staffTimeOff.staffId, ids));
	const { start, end } = dayBounds(day.date, day.zone);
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
				lt(appointment.startsAt, new Date(end.getTime() + MS_PER_DAY)),
				gt(appointment.blockedUntil, new Date(start.getTime() - MS_PER_DAY)),
				excludeAppointmentId ? ne(appointment.id, excludeAppointmentId) : undefined
			)
		);

	return people.map((person) => ({
		id: person.id,
		hours: person.hours,
		timeOff: timeOff.filter((entry) => entry.staffId === person.id),
		busy: busy.filter((slot) => slot.staffId === person.id)
	}));
}

export type FreeTimeSuggestionQuery = {
	locationId: string;
	staffId: string;
	serviceIds: string[];
	/** The local day at the location. */
	date: string;
	/** The appointment being changed, if any. */
	excludeId?: string;
};

/** Staff booking has no notice period or booking window, only the past is closed. */
const STAFF_DAYS_AHEAD = 3650;

/**
 * When a stylist is free for some services on one day, for staff booking an appointment. The same
 * rules as online booking, without its notice and window: inside the location's and stylist's
 * hours, clear of time off and of their other appointments and buffers. Staff can still book any
 * other time and get a warning, and the database's double-booking rule still decides.
 */
export async function suggestFreeTimes(
	companyId: string,
	query: FreeTimeSuggestionQuery,
	locale: string,
	now: Date = new Date()
): Promise<{ time: string; label: string }[]> {
	return withTenant(companyId, async (tx) => {
		const [place] = await tx
			.select({ timeZone: location.timeZone, openingHours: location.openingHours })
			.from(location)
			.where(and(eq(location.id, query.locationId), eq(location.isActive, true)));
		const services = await tx
			.select({ durationMinutes: service.durationMinutes, bufferMinutes: service.bufferMinutes })
			.from(service)
			.where(and(inArray(service.id, query.serviceIds), eq(service.isActive, true)));
		const [person] = await tx
			.select({ id: staff.id, hours: staffLocationHours.hours })
			.from(staffLocationHours)
			.innerJoin(staff, eq(staff.id, staffLocationHours.staffId))
			.where(
				and(
					eq(staffLocationHours.locationId, query.locationId),
					eq(staffLocationHours.staffId, query.staffId),
					eq(staff.isActive, true)
				)
			);
		if (!place || !person || services.length !== new Set(query.serviceIds).size) return [];

		const zone = place.timeZone;
		const candidates = await loadCandidates(
			tx,
			[person],
			{ date: query.date, zone },
			query.excludeId
		);
		return freeTimes({
			date: query.date,
			zone,
			locationHours: place.openingHours,
			candidates,
			durationMinutes: services.reduce((total, row) => total + row.durationMinutes, 0),
			bufferMinutes: Math.max(0, ...services.map((row) => row.bufferMinutes)),
			now,
			minNoticeMinutes: 0,
			maxDaysAhead: STAFF_DAYS_AHEAD
		}).map(({ time }) => ({
			time,
			label: formatMinutes(Number(time.slice(0, 2)) * 60 + Number(time.slice(3)), locale)
		}));
	});
}
