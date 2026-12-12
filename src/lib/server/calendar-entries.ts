import { and, asc, eq, isNotNull, lte, sql } from 'drizzle-orm';
import { ORIGIN } from '$app/env/private';
import { calendarFile, type CalendarEvent } from '#lib/server/calendar-file.ts';
import { db } from '#lib/server/db/index.ts';
import {
	appointment,
	appointmentService,
	client,
	company,
	location,
	service,
	staff
} from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';
import { logHeldBack, releaseEmail, takeEmail } from '#lib/server/email-limits.ts';
import { senderAddress, sendEmail } from '#lib/server/email.ts';
import { formatLongDate, formatTime, toLocal } from '#lib/server/time.ts';
import { m } from '#lib/paraglide/messages.js';

/**
 * A client's calendar entry for an online booking. The confirmation email adds it, and later
 * changes by the salon are emailed as updates, so the entry stays current. A change waits a
 * minute before it's sent, so an edit that's undone straight away sends nothing.
 */
const SETTLE_MS = 60_000;

async function loadEntry(tx: Tx, appointmentId: string) {
	const [row] = await tx
		.select({
			id: appointment.id,
			status: appointment.status,
			startsAt: appointment.startsAt,
			endsAt: appointment.endsAt,
			staffId: appointment.staffId,
			locationId: appointment.locationId,
			sequence: appointment.calendarSequence,
			version: appointment.calendarVersion,
			salonName: company.name,
			locale: company.locale,
			staffName: staff.name,
			locationName: location.name,
			address: location.address,
			phone: location.phone,
			timeZone: location.timeZone,
			firstName: client.firstName,
			email: client.email,
			clientDeleted: sql<boolean>`${client.deletedAt} is not null`
		})
		.from(appointment)
		.innerJoin(company, eq(company.id, appointment.companyId))
		.innerJoin(staff, eq(staff.id, appointment.staffId))
		.innerJoin(location, eq(location.id, appointment.locationId))
		.innerJoin(client, eq(client.id, appointment.clientId))
		.where(eq(appointment.id, appointmentId));
	if (!row) return null;

	const services = await tx
		.select({ name: service.name })
		.from(appointmentService)
		.innerJoin(service, eq(service.id, appointmentService.serviceId))
		.where(eq(appointmentService.appointmentId, appointmentId))
		.orderBy(asc(service.name));
	return { ...row, serviceNames: services.map((line) => line.name) };
}

type Entry = NonNullable<Awaited<ReturnType<typeof loadEntry>>>;

/** Everything the client's entry shows. Two edits that end the same send no update. */
function entryVersion(entry: Entry): string {
	return JSON.stringify([
		entry.startsAt.toISOString(),
		entry.endsAt.toISOString(),
		entry.staffId,
		entry.locationId,
		entry.status === 'cancelled',
		entry.serviceNames
	]);
}

const changeLine = (entry: Entry) =>
	entry.phone
		? m.email_reminder_change_phone({ phone: entry.phone })
		: m.email_reminder_change({ salon: entry.salonName });

/** The entry's details. Never notes or allergies, which calendars often share or sync. */
function entryEvent(entry: Entry, sequence: number, invite: boolean): CalendarEvent {
	const organizer = senderAddress() ?? `no-reply@${new URL(ORIGIN).hostname}`;
	return {
		uid: `${entry.id}@${new URL(ORIGIN).hostname}`,
		sequence,
		startsAt: entry.startsAt,
		endsAt: entry.endsAt,
		summary: m.calendar_summary({
			services: entry.serviceNames.join(', '),
			salon: entry.salonName
		}),
		location: [entry.locationName, entry.address].filter(Boolean).join(', '),
		description: m.calendar_description({ stylist: entry.staffName, change: changeLine(entry) }),
		cancelled: entry.status === 'cancelled',
		...(invite && {
			organizer: { name: entry.salonName, email: organizer },
			attendee: { name: entry.firstName, email: entry.email }
		})
	};
}

function when(entry: Entry) {
	return {
		date: formatLongDate(toLocal(entry.startsAt, entry.timeZone).date, entry.locale),
		time: formatTime(entry.startsAt, entry.locale, entry.timeZone)
	};
}

/** The invitation for a new online booking's confirmation email. */
export async function bookingInvite(companyId: string, appointmentId: string) {
	const entry = await withTenant(companyId, (tx) => loadEntry(tx, appointmentId));
	if (!entry) return null;
	return {
		calendar: {
			method: 'REQUEST' as const,
			content: calendarFile(entryEvent(entry, 0, true), 'REQUEST')
		},
		version: entryVersion(entry)
	};
}

/** Called once the confirmation email with the invitation has gone out. */
export async function markEntryAdded(companyId: string, appointmentId: string, version: string) {
	await withTenant(companyId, (tx) =>
		tx
			.update(appointment)
			.set({ calendarSequence: 0, calendarVersion: version, calendarPending: false })
			.where(eq(appointment.id, appointmentId))
	);
}

/** A calendar file to download from the booking page, for calendars the email didn't reach. */
export async function downloadableEntry(companyId: string, appointmentId: string) {
	const entry = await withTenant(companyId, (tx) => loadEntry(tx, appointmentId));
	if (!entry) return null;
	const event = entryEvent(entry, entry.sequence ?? 0, false);
	return { event, file: calendarFile(event, 'PUBLISH') };
}

/** The email that updates or removes the client's entry, with its invitation. */
export function changeEmail(entry: Entry, sequence: number) {
	const { date, time } = when(entry);
	const event = entryEvent(entry, sequence, true);

	if (entry.status === 'cancelled') {
		return {
			to: entry.email,
			subject: m.email_calendar_cancelled_subject({ salon: entry.salonName }),
			text: m.email_calendar_cancelled_body({
				name: entry.firstName,
				salon: entry.salonName,
				date,
				time,
				again: entry.phone
					? m.email_calendar_book_again_phone({ phone: entry.phone })
					: m.email_calendar_book_again({ salon: entry.salonName })
			}),
			calendar: { method: 'CANCEL' as const, content: calendarFile(event, 'CANCEL') }
		};
	}

	return {
		to: entry.email,
		subject: m.email_calendar_changed_subject({ salon: entry.salonName }),
		text: m.email_calendar_changed_body({
			name: entry.firstName,
			salon: entry.salonName,
			services: entry.serviceNames.join(', '),
			date,
			time,
			stylist: entry.staffName,
			where: [entry.locationName, entry.address].filter(Boolean).join(', '),
			change: changeLine(entry)
		}),
		calendar: { method: 'REQUEST' as const, content: calendarFile(event, 'REQUEST') }
	};
}

async function updateCompanies(): Promise<string[]> {
	const rows = await db.execute<{ id: string }>(sql`select calendar_update_companies() as id`);
	return rows.map((row) => row.id);
}

/**
 * Emails every pending calendar update, and returns how many went out. Like reminders, each
 * one is claimed first, so it goes out once, and a failed send is tried again on the next run.
 */
export async function sendCalendarUpdates(now: Date = new Date()): Promise<number> {
	let sent = 0;
	for (const companyId of await updateCompanies()) {
		sent += await sendCompanyUpdates(companyId, now);
	}
	return sent;
}

async function sendCompanyUpdates(companyId: string, now: Date): Promise<number> {
	const settled = new Date(now.getTime() - SETTLE_MS);
	const claimed = await withTenant(companyId, async (tx) => {
		const rows = await tx
			.update(appointment)
			.set({ calendarPending: false })
			.where(
				and(
					eq(appointment.calendarPending, true),
					isNotNull(appointment.calendarSequence),
					lte(appointment.updatedAt, settled)
				)
			)
			.returning({ id: appointment.id });
		const entries = [];
		for (const row of rows) {
			const entry = await loadEntry(tx, row.id);
			if (entry) entries.push(entry);
		}
		return entries;
	});

	let sent = 0;
	let held = 0;
	for (const entry of claimed) {
		const version = entryVersion(entry);
		if (version === entry.version) continue;

		// Left pending when it isn't sent, so the next run tries again.
		const retry = () =>
			withTenant(companyId, (tx) =>
				tx.update(appointment).set({ calendarPending: true }).where(eq(appointment.id, entry.id))
			);

		// Past appointments, and clients whose details were erased, get no email.
		const reachable = entry.email !== '' && !entry.clientDeleted && entry.startsAt > now;
		const allowance = reachable ? await takeEmail(companyId, entry.email, now) : null;
		if (reachable && !allowance) {
			held += 1;
			await retry();
			continue;
		}

		const sequence = (entry.sequence ?? 0) + 1;
		try {
			if (allowance) {
				await sendEmail(changeEmail(entry, sequence));
				sent += 1;
			}
			await withTenant(companyId, (tx) =>
				tx
					.update(appointment)
					.set({ calendarSequence: sequence, calendarVersion: version })
					.where(eq(appointment.id, entry.id))
			);
		} catch {
			console.error('Failed to send calendar update email');
			if (allowance) await releaseEmail(companyId, allowance);
			await retry();
		}
	}
	logHeldBack(companyId, held, 'calendar updates');
	return sent;
}
