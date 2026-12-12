import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, asc, count, eq, inArray, isNull, not, sql } from 'drizzle-orm';
import { ONLINE_BOOKING_HOURLY_LIMIT } from '$app/env/private';
import { createAppointment, setAppointmentStatus } from '#lib/server/appointments.ts';
import { db } from '#lib/server/db/index.ts';
import {
	appointment,
	appointmentService,
	client,
	company,
	location,
	service,
	staff,
	staffLocationHours,
	staffService
} from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';
import { loadCandidates } from '#lib/server/booking-free-times.ts';
import { freeTimes, type FreeTime } from '#lib/server/free-times.ts';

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

		const candidates = await loadCandidates(tx, able, {
			date: query.date,
			zone: place.timeZone
		});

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

/** Everything a client may see on a salon's booking page. Nothing about any client. */
export async function getPublicSalon(companyId: string) {
	return withTenant(companyId, async (tx) => {
		const [settings] = await tx
			.select({
				name: company.name,
				currency: company.currency,
				locale: company.locale,
				cancelCutoffHours: company.bookingCancelCutoffHours
			})
			.from(company);
		const locations = await tx
			.select({
				id: location.id,
				name: location.name,
				address: location.address,
				phone: location.phone,
				openingHours: location.openingHours,
				timeZone: location.timeZone
			})
			.from(location)
			.where(eq(location.isActive, true))
			.orderBy(asc(location.name), asc(location.id));
		const services = await tx
			.select({
				id: service.id,
				name: service.name,
				category: service.category,
				priceMinor: service.priceMinor,
				durationMinutes: service.durationMinutes
			})
			.from(service)
			.where(and(eq(service.isActive, true), eq(service.bookableOnline, true)))
			.orderBy(asc(service.category), asc(service.name), asc(service.id));
		const stylists = await tx
			.select({ id: staff.id, name: staff.name, locationId: staffLocationHours.locationId })
			.from(staff)
			.innerJoin(staffLocationHours, eq(staffLocationHours.staffId, staff.id))
			.where(and(eq(staff.isActive, true), eq(staff.bookableOnline, true)))
			.orderBy(asc(staff.name), asc(staff.id));
		if (!settings) return null;
		return { ...settings, locations, services, stylists };
	});
}

export type OnlineBookingInput = FreeTimeQuery & {
	time: string;
	firstName: string;
	lastName: string;
	email: string;
	phone: string;
};

export type OnlineBookingResult =
	| { status: 'saved'; token: string }
	| { status: 'taken' }
	| { status: 'busy' }
	| { status: 'invalid' };

/**
 * Online bookings this salon received in the last hour. Anyone can book without an account, so
 * past the hourly limit the page asks clients to try later or call, and a flood of fake bookings
 * can't fill the calendar. Two bookings at the same moment can both pass the check, which only
 * matters at the limit. Bookings made by staff don't count.
 */
async function bookedOnlineLastHour(companyId: string) {
	const [row] = await withTenant(companyId, (tx) =>
		tx
			.select({ total: count() })
			.from(appointment)
			.where(
				and(
					eq(appointment.source, 'online'),
					sql`${appointment.createdAt} > now() - interval '1 hour'`
				)
			)
	);
	return row?.total ?? 0;
}

const hashSecret = (secret: string) => createHash('sha256').update(secret).digest('hex');

/**
 * Books from the public page. The time must still be free; for "anyone" the least busy free
 * stylist gets it. A client with the same email at this salon is linked, otherwise a new client
 * is created. Returns the cancellation token, `<appointmentId>.<secret>`; only its hash is kept.
 */
export async function bookOnline(
	companyId: string,
	input: OnlineBookingInput,
	now: Date = new Date()
): Promise<OnlineBookingResult> {
	if ((await bookedOnlineLastHour(companyId)) >= ONLINE_BOOKING_HOURLY_LIMIT) {
		return { status: 'busy' };
	}
	const { times } = await getFreeTimes(companyId, input, now);
	const slot = times.find((row) => row.time === input.time);
	const staffId = input.staffId ?? slot?.staffIds[0];
	if (!slot || !staffId || !slot.staffIds.includes(staffId)) return { status: 'taken' };

	const email = input.email.trim().toLowerCase();
	const existing = await withTenant(companyId, (tx) =>
		tx
			.select({ id: client.id })
			.from(client)
			.where(and(sql`lower(${client.email}) = ${email}`, isNull(client.deletedAt)))
			.orderBy(asc(client.createdAt))
			.limit(1)
	);

	const secret = randomBytes(24).toString('base64url');
	const result = await createAppointment(
		companyId,
		input.locationId,
		{
			client: existing[0]
				? { id: existing[0].id }
				: { firstName: input.firstName, lastName: input.lastName, phone: input.phone, email },
			staffId,
			serviceIds: input.serviceIds,
			date: input.date,
			time: input.time,
			notes: '',
			// Free times already keep to hours, time off and skills.
			confirmed: true
		},
		{ source: 'online', cancelTokenHash: hashSecret(secret) }
	);

	if (result.status === 'saved') return { status: 'saved', token: `${result.id}.${secret}` };
	if (result.status === 'conflict') return { status: 'taken' };
	return { status: 'invalid' };
}

/** Splits `<appointmentId>.<secret>`, or null if it isn't shaped like one. */
function parseToken(token: string) {
	const [id, secret, ...rest] = token.split('.');
	if (!id || !secret || rest.length > 0 || !/^[0-9a-f-]{36}$/.test(id)) return null;
	return { id, secretHash: hashSecret(secret) };
}

/** The booking behind a cancellation link, or null if the link doesn't match one. */
export async function getOnlineBooking(companyId: string, token: string, now: Date = new Date()) {
	const parsed = parseToken(token);
	if (!parsed) return null;

	return withTenant(companyId, async (tx) => {
		const [row] = await tx
			.select({
				id: appointment.id,
				status: appointment.status,
				startsAt: appointment.startsAt,
				cancelTokenHash: appointment.cancelTokenHash,
				locationName: location.name,
				address: location.address,
				timeZone: location.timeZone,
				staffName: staff.name,
				cutoffHours: company.bookingCancelCutoffHours
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.innerJoin(company, eq(company.id, appointment.companyId))
			.where(and(eq(appointment.id, parsed.id), eq(appointment.source, 'online')));
		if (!row?.cancelTokenHash || !sameHash(row.cancelTokenHash, parsed.secretHash)) return null;

		const services = await tx
			.select({ name: service.name })
			.from(appointmentService)
			.innerJoin(service, eq(service.id, appointmentService.serviceId))
			.where(eq(appointmentService.appointmentId, row.id))
			.orderBy(asc(service.name));

		const cutoff = row.startsAt.getTime() - row.cutoffHours * 3_600_000;
		return {
			id: row.id,
			status: row.status,
			startsAt: row.startsAt,
			timeZone: row.timeZone,
			locationName: row.locationName,
			address: row.address,
			staffName: row.staffName,
			serviceNames: services.map((line) => line.name),
			canCancel: row.status === 'booked' && now.getTime() < cutoff
		};
	});
}

/** Cancels from the link, if it matches and it's still before the cutoff. */
export async function cancelOnlineBooking(
	companyId: string,
	token: string,
	now: Date = new Date()
): Promise<'cancelled' | 'too_late' | 'not_found'> {
	const booking = await getOnlineBooking(companyId, token, now);
	if (!booking) return 'not_found';
	if (!booking.canCancel) return 'too_late';
	const result = await setAppointmentStatus(companyId, booking.id, 'cancelled', now);
	return result === 'ok' ? 'cancelled' : 'too_late';
}

function sameHash(stored: string, given: string): boolean {
	const a = Buffer.from(stored);
	const b = Buffer.from(given);
	return a.length === b.length && timingSafeEqual(a, b);
}
