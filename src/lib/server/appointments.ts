import { and, asc, count, desc, eq, gt, inArray, lt, ne, sql } from 'drizzle-orm';
import { recordEvent, type Actor } from '#lib/server/audit.ts';
import { bookingWarnings, type BookingWarning } from '#lib/server/availability.ts';
import {
	appointment,
	appointmentService,
	client,
	company,
	location,
	payment,
	service,
	staff,
	staffLocationHours,
	staffService,
	staffTimeOff
} from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';
import { paid, type PaymentPart } from '#lib/server/payments.ts';
import { dayOfWeek, localToUtc, toLocal } from '#lib/server/time.ts';

export type AppointmentStatus = 'booked' | 'completed' | 'cancelled' | 'no_show';

/** True when the client has a calendar entry from Chairside to keep current. */
const hasCalendarEntry = sql<boolean>`${appointment.calendarSequence} is not null`;

export type BookingInput = {
	client: { id: string } | { firstName: string; lastName: string; phone: string; email?: string };
	staffId: string;
	serviceIds: string[];
	date: string;
	time: string;
	notes: string;
	/** The person booking has seen the warnings and wants to go ahead. */
	confirmed: boolean;
};

export type BookingResult =
	| { status: 'saved'; id: string; date: string }
	| { status: 'warnings'; warnings: BookingWarning[] }
	| { status: 'conflict' }
	| { status: 'time_gap' }
	| { status: 'invalid' };

/** Statuses that occupy the stylist's time. Must match the exclusion constraint's condition. */
const BLOCKING: AppointmentStatus[] = ['booked', 'completed'];

const MS_PER_MINUTE = 60_000;

/** Postgres error 23P01: the exclusion constraint rejected an overlapping appointment. */
function isOverlapError(error: unknown): boolean {
	return (error as { cause?: { code?: unknown } })?.cause?.code === '23P01';
}

/** Whether the stylist is busy, buffers included, at any moment from `startsAt` to `blockedUntil`. */
async function hasOverlap(
	tx: Tx,
	staffId: string,
	startsAt: Date,
	blockedUntil: Date,
	excludeId?: string
): Promise<boolean> {
	const rows = await tx
		.select({ id: appointment.id })
		.from(appointment)
		.where(
			and(
				eq(appointment.staffId, staffId),
				inArray(appointment.status, BLOCKING),
				lt(appointment.startsAt, blockedUntil),
				gt(appointment.blockedUntil, startsAt),
				excludeId ? ne(appointment.id, excludeId) : undefined
			)
		)
		.limit(1);
	return rows.length > 0;
}

type Existing = {
	id: string;
	staffId: string;
	clientId: string;
	captured: { serviceId: string; priceMinor: number; durationMinutes: number }[];
};

/**
 * Checks a booking against everything except the database's own overlap protection, and
 * returns what to save. When editing, `existing` lets things that have since been deactivated
 * stay on the appointment, and keeps the prices and durations captured when it was booked.
 */
async function planBooking(tx: Tx, locationId: string, input: BookingInput, existing?: Existing) {
	const [place] = await tx.select().from(location).where(eq(location.id, locationId));
	if (!place || (!existing && !place.isActive)) return { status: 'invalid' as const };

	const [stylist] = await tx.select().from(staff).where(eq(staff.id, input.staffId));
	if (!stylist || (!stylist.isActive && existing?.staffId !== stylist.id)) {
		return { status: 'invalid' as const };
	}

	if ('id' in input.client) {
		const [person] = await tx.select().from(client).where(eq(client.id, input.client.id));
		if (!person || (person.archivedAt && existing?.clientId !== person.id)) {
			return { status: 'invalid' as const };
		}
	}

	const serviceIds = [...new Set(input.serviceIds)];
	const menu = await tx.select().from(service).where(inArray(service.id, serviceIds));
	if (menu.length !== serviceIds.length) return { status: 'invalid' as const };

	const lines = [];
	for (const item of menu) {
		const captured = existing?.captured.find((line) => line.serviceId === item.id);
		if (!captured && !item.isActive) return { status: 'invalid' as const };
		lines.push({
			serviceId: item.id,
			priceMinor: captured?.priceMinor ?? item.priceMinor,
			durationMinutes: captured?.durationMinutes ?? item.durationMinutes
		});
	}

	const startsAt = localToUtc(input.date, input.time, place.timeZone);
	if (!startsAt) return { status: 'time_gap' as const };

	const minutes = lines.reduce((total, line) => total + line.durationMinutes, 0);
	const endsAt = new Date(startsAt.getTime() + minutes * MS_PER_MINUTE);
	// One cleanup after the whole visit: the longest buffer of its services, at today's settings.
	const bufferMinutes = Math.max(0, ...menu.map((item) => item.bufferMinutes));
	const blockedUntil = new Date(endsAt.getTime() + bufferMinutes * MS_PER_MINUTE);

	if (await hasOverlap(tx, stylist.id, startsAt, blockedUntil, existing?.id)) {
		return { status: 'conflict' as const };
	}

	if (!input.confirmed) {
		const [[assignment], timeOff, skills] = await Promise.all([
			tx
				.select({ hours: staffLocationHours.hours })
				.from(staffLocationHours)
				.where(
					and(
						eq(staffLocationHours.staffId, stylist.id),
						eq(staffLocationHours.locationId, place.id)
					)
				),
			tx.select().from(staffTimeOff).where(eq(staffTimeOff.staffId, stylist.id)),
			tx
				.select({ serviceId: staffService.serviceId })
				.from(staffService)
				.where(eq(staffService.staffId, stylist.id))
		]);

		const warnings = bookingWarnings({
			start: toLocal(startsAt, place.timeZone),
			end: toLocal(endsAt, place.timeZone),
			day: dayOfWeek(input.date),
			locationHours: place.openingHours,
			staffHours: assignment?.hours ?? null,
			timeOff,
			serviceIds,
			performedServiceIds: skills.map((row) => row.serviceId)
		});
		if (warnings.length > 0) return { status: 'warnings' as const, warnings };
	}

	return { status: 'ok' as const, startsAt, endsAt, bufferMinutes, lines };
}

async function resolveClientId(tx: Tx, companyId: string, input: BookingInput): Promise<string> {
	if ('id' in input.client) return input.client.id;

	const [created] = await tx
		.insert(client)
		.values({ companyId, ...input.client })
		.returning({ id: client.id });
	return (created as { id: string }).id;
}

/** How an appointment came in. Online bookings keep a hash of their cancellation link's secret. */
export type BookingOrigin = { source: 'staff' } | { source: 'online'; cancelTokenHash: string };

/** Books an appointment. Simultaneous requests for the same slot can't both succeed. */
export async function createAppointment(
	companyId: string,
	locationId: string,
	input: BookingInput,
	origin: BookingOrigin = { source: 'staff' }
): Promise<BookingResult> {
	try {
		return await withTenant(companyId, async (tx) => {
			const plan = await planBooking(tx, locationId, input);
			if (plan.status !== 'ok') return plan;

			const clientId = await resolveClientId(tx, companyId, input);
			const [created] = await tx
				.insert(appointment)
				.values({
					companyId,
					locationId,
					clientId,
					staffId: input.staffId,
					startsAt: plan.startsAt,
					endsAt: plan.endsAt,
					bufferMinutes: plan.bufferMinutes,
					notes: input.notes,
					source: origin.source,
					cancelTokenHash: origin.source === 'online' ? origin.cancelTokenHash : null
				})
				.returning({ id: appointment.id });
			const id = (created as { id: string }).id;

			await tx
				.insert(appointmentService)
				.values(plan.lines.map((line) => ({ companyId, appointmentId: id, ...line })));

			return { status: 'saved' as const, id, date: input.date };
		});
	} catch (error) {
		if (isOverlapError(error)) return { status: 'conflict' };
		throw error;
	}
}

export type MoveInput = { staffId: string; date: string; time: string; confirmed: boolean };

/**
 * Moves a booked appointment to another time or stylist at the same location, keeping its client,
 * services and notes. The same checks apply as when editing it in the form.
 */
export async function moveAppointment(
	companyId: string,
	appointmentId: string,
	move: MoveInput
): Promise<BookingResult> {
	const current = await getAppointment(companyId, appointmentId);
	if (!current || current.status !== 'booked') return { status: 'invalid' };

	return updateAppointment(companyId, appointmentId, {
		client: { id: current.clientId },
		staffId: move.staffId,
		serviceIds: current.services.map((line) => line.serviceId),
		date: move.date,
		time: move.time,
		notes: current.notes,
		confirmed: move.confirmed
	});
}

/** Changes or reschedules a booked appointment. Its location can't change. */
export async function updateAppointment(
	companyId: string,
	appointmentId: string,
	input: BookingInput
): Promise<BookingResult> {
	try {
		return await withTenant(companyId, async (tx) => {
			const [current] = await tx
				.select()
				.from(appointment)
				.where(eq(appointment.id, appointmentId))
				.for('update');
			if (!current || current.status !== 'booked') return { status: 'invalid' as const };

			const captured = await tx
				.select()
				.from(appointmentService)
				.where(eq(appointmentService.appointmentId, appointmentId));

			const plan = await planBooking(tx, current.locationId, input, {
				id: current.id,
				staffId: current.staffId,
				clientId: current.clientId,
				captured
			});
			if (plan.status !== 'ok') return plan;

			await tx
				.update(appointment)
				.set({
					clientId: await resolveClientId(tx, companyId, input),
					staffId: input.staffId,
					startsAt: plan.startsAt,
					endsAt: plan.endsAt,
					bufferMinutes: plan.bufferMinutes,
					notes: input.notes,
					// A reminder sent for the old time is now wrong, so it needs sending again.
					...(plan.startsAt.getTime() !== current.startsAt.getTime() && {
						reminderSentAt: null,
						reminderEmailedAt: null
					}),
					// The calendar job decides whether the client's entry actually changed.
					calendarPending: hasCalendarEntry
				})
				.where(eq(appointment.id, appointmentId));

			await tx
				.delete(appointmentService)
				.where(eq(appointmentService.appointmentId, appointmentId));
			await tx
				.insert(appointmentService)
				.values(plan.lines.map((line) => ({ companyId, appointmentId, ...line })));

			return { status: 'saved' as const, id: appointmentId, date: input.date };
		});
	} catch (error) {
		if (isOverlapError(error)) return { status: 'conflict' };
		throw error;
	}
}

export type StatusResult =
	'ok' | 'not_found' | 'not_allowed' | 'too_early' | 'conflict' | 'has_payment';

/**
 * booked -> no_show or cancelled, and back to booked to undo a mistake. Completing goes through
 * `completeAppointment`, because it records a payment. An appointment with a recorded payment
 * can't be reopened until the payment is removed, so reports always match the appointments.
 */
export async function setAppointmentStatus(
	companyId: string,
	appointmentId: string,
	status: Exclude<AppointmentStatus, 'completed'>,
	now: Date = new Date()
): Promise<StatusResult> {
	try {
		return await withTenant(companyId, async (tx) => {
			const [current] = await tx
				.select()
				.from(appointment)
				.where(eq(appointment.id, appointmentId))
				.for('update');
			if (!current) return 'not_found';

			const allowed =
				status === 'booked' ? current.status !== 'booked' : current.status === 'booked';
			if (!allowed) return 'not_allowed';

			if (status === 'no_show' && current.startsAt > now) return 'too_early';

			if (status === 'booked') {
				const [paid] = await tx
					.select({ id: payment.id })
					.from(payment)
					.where(eq(payment.appointmentId, appointmentId));
				if (paid) return 'has_payment';
			}

			await tx
				.update(appointment)
				.set({
					status,
					// Cancelling removes the client's calendar entry, and reopening adds it back.
					...(status !== 'no_show' && { calendarPending: hasCalendarEntry })
				})
				.where(eq(appointment.id, appointmentId));
			return 'ok';
		});
	} catch (error) {
		// Reopening can clash with a booking made after this one was cancelled.
		if (isOverlapError(error)) return 'conflict';
		throw error;
	}
}

/** Adds up payment parts, for the audit log and the appointment page. */
function totals(parts: { method: string; amountMinor: number; tipMinor?: number }[]) {
	return {
		amountMinor: parts.reduce((sum, part) => sum + part.amountMinor, 0),
		tipMinor: parts.reduce((sum, part) => sum + (part.tipMinor ?? 0), 0),
		methods: parts.map((part) => part.method)
	};
}

/**
 * Completes a booked appointment and records its payment together. Also records a payment on an
 * appointment that's already completed but has none, such as after a payment was removed. Each
 * part is one method; the database refuses two parts with the same method.
 */
export async function completeAppointment(
	companyId: string,
	appointmentId: string,
	parts: [PaymentPart, ...PaymentPart[]],
	now: Date = new Date(),
	actor: Actor | null = null
): Promise<'ok' | 'not_found' | 'not_allowed' | 'too_early'> {
	return withTenant(companyId, async (tx) => {
		const [current] = await tx
			.select()
			.from(appointment)
			.where(eq(appointment.id, appointmentId))
			.for('update');
		if (!current) return 'not_found';
		if (current.status !== 'booked' && current.status !== 'completed') return 'not_allowed';

		if (current.status === 'booked' && current.startsAt > now) return 'too_early';

		const [paid] = await tx
			.select({ id: payment.id })
			.from(payment)
			.where(eq(payment.appointmentId, appointmentId));
		if (paid) return 'not_allowed';

		const [owner] = await tx.select({ currency: company.currency }).from(company);
		const currency = (owner as { currency: string }).currency;

		await tx
			.update(appointment)
			.set({ status: 'completed' })
			.where(eq(appointment.id, appointmentId));
		await tx.insert(payment).values(
			parts.map((part) => ({
				companyId,
				appointmentId,
				amountMinor: part.amountMinor,
				tipMinor: part.tipMinor ?? 0,
				currency,
				method: part.method
			}))
		);
		await recordEvent(tx, companyId, actor, 'payment_recorded', appointmentId, {
			...totals(parts),
			currency
		});
		return 'ok';
	});
}

/** Removes a recorded payment so it can be corrected, or the appointment reopened. */
export async function removePayment(
	companyId: string,
	appointmentId: string,
	actor: Actor | null = null
): Promise<void> {
	await withTenant(companyId, async (tx) => {
		const removed = await tx
			.delete(payment)
			.where(eq(payment.appointmentId, appointmentId))
			.returning();
		const [first] = removed;
		if (first) {
			await recordEvent(tx, companyId, actor, 'payment_removed', appointmentId, {
				...totals(removed),
				currency: first.currency
			});
		}
	});
}

async function withLines<T extends { id: string }>(tx: Tx, rows: T[]) {
	if (rows.length === 0) return [];

	const lines = await tx
		.select({
			appointmentId: appointmentService.appointmentId,
			serviceId: appointmentService.serviceId,
			name: service.name,
			priceMinor: appointmentService.priceMinor,
			durationMinutes: appointmentService.durationMinutes
		})
		.from(appointmentService)
		.innerJoin(service, eq(service.id, appointmentService.serviceId))
		.where(
			inArray(
				appointmentService.appointmentId,
				rows.map((row) => row.id)
			)
		)
		// Lines have no stored position, so name order keeps every screen consistent.
		.orderBy(service.name, service.id);

	return rows.map((row) => {
		const own = lines.filter((line) => line.appointmentId === row.id);
		return {
			...row,
			services: own,
			totalMinor: own.reduce((total, line) => total + line.priceMinor, 0)
		};
	});
}

const summaryFields = {
	id: appointment.id,
	locationId: appointment.locationId,
	clientId: appointment.clientId,
	staffId: appointment.staffId,
	startsAt: appointment.startsAt,
	endsAt: appointment.endsAt,
	blockedUntil: appointment.blockedUntil,
	status: appointment.status,
	source: appointment.source,
	notes: appointment.notes,
	clientFirstName: client.firstName,
	clientLastName: client.lastName,
	staffName: staff.name,
	staffColor: staff.colorIndex
};

/** Who an appointment is with and where, for access checks. Null if it doesn't exist. */
export async function getAppointmentPlace(companyId: string, appointmentId: string) {
	const [row] = await withTenant(companyId, (tx) =>
		tx
			.select({ staffId: appointment.staffId, locationId: appointment.locationId })
			.from(appointment)
			.where(eq(appointment.id, appointmentId))
	);
	return row ?? null;
}

export async function getAppointment(companyId: string, appointmentId: string) {
	return withTenant(companyId, async (tx) => {
		const rows = await tx
			.select({
				...summaryFields,
				clientAllergies: client.allergies,
				clientPhone: client.phone,
				clientDeletedAt: client.deletedAt,
				locationName: location.name,
				timeZone: location.timeZone
			})
			.from(appointment)
			.innerJoin(client, eq(client.id, appointment.clientId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.innerJoin(location, eq(location.id, appointment.locationId))
			.where(eq(appointment.id, appointmentId));

		const [row] = await withLines(tx, rows);
		if (!row) return null;

		const parts = await tx
			.select({
				method: payment.method,
				amountMinor: payment.amountMinor,
				tipMinor: payment.tipMinor,
				currency: payment.currency,
				recordedAt: payment.recordedAt
			})
			.from(payment)
			.where(eq(payment.appointmentId, appointmentId))
			.orderBy(payment.method);
		const [first] = parts;
		return {
			...row,
			payment: first
				? { ...totals(parts), parts, currency: first.currency, recordedAt: first.recordedAt }
				: null
		};
	});
}

/**
 * Everything a location's calendar needs for a period, including stylists' hours and time off.
 * With `onlyStaffId`, just that stylist's column, for a stylist looking at their own schedule.
 */
export async function getCalendarData(
	companyId: string,
	locationId: string,
	range: { start: Date; end: Date; firstDate: string; lastDate: string },
	onlyStaffId: string | null = null
) {
	return withTenant(companyId, async (tx) => {
		const rows = await tx
			.select({
				...summaryFields,
				// Only whether there are any: the card flags them, the appointment page has the text.
				clientHasAllergies: sql<boolean>`${client.allergies} <> ''`
			})
			.from(appointment)
			.innerJoin(client, eq(client.id, appointment.clientId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.where(
				and(
					eq(appointment.locationId, locationId),
					onlyStaffId ? eq(appointment.staffId, onlyStaffId) : undefined,
					lt(appointment.startsAt, range.end),
					gt(appointment.endsAt, range.start)
				)
			)
			.orderBy(appointment.startsAt);
		const appointments = await withLines(tx, rows);

		const assigned = await tx
			.select({
				id: staff.id,
				name: staff.name,
				isActive: staff.isActive,
				colorIndex: staff.colorIndex,
				hours: staffLocationHours.hours
			})
			.from(staffLocationHours)
			.innerJoin(staff, eq(staff.id, staffLocationHours.staffId))
			.where(
				and(
					eq(staffLocationHours.locationId, locationId),
					onlyStaffId ? eq(staffLocationHours.staffId, onlyStaffId) : undefined
				)
			)
			.orderBy(staff.name, staff.id);

		const staffIds = assigned.map((person) => person.id);
		const timeOff =
			staffIds.length === 0
				? []
				: await tx.select().from(staffTimeOff).where(inArray(staffTimeOff.staffId, staffIds));

		return {
			appointments,
			assigned,
			timeOff: timeOff.filter(
				(entry) => entry.startDate <= range.lastDate && entry.endDate >= range.firstDate
			)
		};
	});
}

/** A client's most recent appointments at any location, newest first. */
export async function listClientAppointments(companyId: string, clientId: string, limit = 100) {
	return withTenant(companyId, async (tx) => {
		const rows = await tx
			.select({
				id: appointment.id,
				startsAt: appointment.startsAt,
				status: appointment.status,
				staffName: staff.name,
				locationName: location.name,
				timeZone: location.timeZone,
				paidMinor: paid.amountMinor,
				tipMinor: paid.tipMinor,
				paidMethods: paid.methods
			})
			.from(appointment)
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.innerJoin(location, eq(location.id, appointment.locationId))
			.leftJoin(paid, eq(paid.appointmentId, appointment.id))
			.where(eq(appointment.clientId, clientId))
			.orderBy(desc(appointment.startsAt))
			.limit(limit);
		return withLines(tx, rows);
	});
}

/**
 * A location's appointments for one local day, grouped by stylist in name order, for printing.
 * Cancelled appointments are left out. Allergies are included because stylists need them at
 * the chair.
 */
export async function getDaySheet(
	companyId: string,
	locationId: string,
	range: { start: Date; end: Date }
) {
	const rows = await withTenant(companyId, async (tx) => {
		const found = await tx
			.select({
				id: appointment.id,
				startsAt: appointment.startsAt,
				endsAt: appointment.endsAt,
				status: appointment.status,
				notes: appointment.notes,
				staffId: staff.id,
				staffName: staff.name,
				clientFirstName: client.firstName,
				clientLastName: client.lastName,
				clientPhone: client.phone,
				clientAllergies: client.allergies
			})
			.from(appointment)
			.innerJoin(client, eq(client.id, appointment.clientId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.where(
				and(
					eq(appointment.locationId, locationId),
					ne(appointment.status, 'cancelled'),
					lt(appointment.startsAt, range.end),
					gt(appointment.endsAt, range.start)
				)
			)
			.orderBy(staff.name, staff.id, appointment.startsAt);
		return withLines(tx, found);
	});

	const stylists: { id: string; name: string; appointments: typeof rows }[] = [];
	for (const row of rows) {
		const last = stylists.at(-1);
		if (last?.id === row.staffId) last.appointments.push(row);
		else stylists.push({ id: row.staffId, name: row.staffName, appointments: [row] });
	}
	return stylists;
}

/**
 * A client's headline numbers across all locations: completed visits, what they've paid in
 * total, their last completed visit and their next booking after `now`.
 */
export async function getClientSummary(companyId: string, clientId: string, now = new Date()) {
	return withTenant(companyId, async (tx) => {
		const [totals] = await tx
			.select({
				visits: count(),
				spentMinor: sql<number>`coalesce(sum(${paid.amountMinor}), 0)`.mapWith(Number)
			})
			.from(appointment)
			.leftJoin(paid, eq(paid.appointmentId, appointment.id))
			.where(and(eq(appointment.clientId, clientId), eq(appointment.status, 'completed')));

		const [last] = await tx
			.select({ startsAt: appointment.startsAt, timeZone: location.timeZone })
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.where(and(eq(appointment.clientId, clientId), eq(appointment.status, 'completed')))
			.orderBy(desc(appointment.startsAt))
			.limit(1);

		const [next] = await tx
			.select({
				id: appointment.id,
				startsAt: appointment.startsAt,
				timeZone: location.timeZone,
				staffName: staff.name
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.where(
				and(
					eq(appointment.clientId, clientId),
					eq(appointment.status, 'booked'),
					gt(appointment.startsAt, now)
				)
			)
			.orderBy(asc(appointment.startsAt))
			.limit(1);

		return {
			visits: totals?.visits ?? 0,
			spentMinor: totals?.spentMinor ?? 0,
			last: last ?? null,
			next: next ?? null
		};
	});
}
