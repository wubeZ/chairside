import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	createAppointment,
	setAppointmentStatus,
	updateAppointment,
	type BookingInput
} from '#lib/server/appointments.ts';
import { createClient } from '#lib/server/clients.ts';
import { createCompany, listLocations } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { appointment, company, location, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { addStaffToLocation, createStaff } from '#lib/server/staff.ts';
import { RECIPIENT_DAILY_LIMIT, releaseEmail, takeEmail } from './email-limits';
import { bookingInvite, markEntryAdded, sendCalendarUpdates } from './calendar-entries';

type Email = {
	to: string;
	subject: string;
	text: string;
	calendar?: { method: string; content: string };
};

/** `failFor` makes the provider refuse emails to one address, as if it were down. */
const outbox = vi.hoisted(() => ({ sent: [] as Email[], failFor: '' }));

vi.mock('#lib/server/email.ts', () => ({
	canSendEmail: () => true,
	senderAddress: () => 'hello@glow.test',
	sendEmail: async (email: Email) => {
		if (email.to === outbox.failFor) throw new Error('Provider down');
		outbox.sent.push(email);
	}
}));

const DATE = '2030-01-08';
/** Changes wait a minute before they're sent, so the job runs as if two minutes had passed. */
const later = () => new Date(Date.now() + 2 * 60_000);

const companyIds: string[] = [];
const userIds: string[] = [];
let companyId: string;
let locationId: string;
let serviceId: string;

beforeAll(async () => {
	const ownerId = randomUUID();
	await db.insert(user).values({ id: ownerId, name: 'O', email: `${ownerId}@example.test` });
	userIds.push(ownerId);
	companyId = await createCompany(ownerId, {
		name: 'Glow',
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Downtown',
		timeZone: 'UTC'
	});
	companyIds.push(companyId);
	await withTenant(companyId, (tx) =>
		tx.update(location).set({ address: '12 Main Street', phone: '555 0100' })
	);
	locationId = (await listLocations(companyId))[0]!.id;
	await createService(companyId, {
		name: 'Cut',
		category: 'C',
		priceMinor: 100,
		durationMinutes: 45
	});
	serviceId = (await listServices(companyId))[0]!.id;
});

beforeEach(() => {
	outbox.sent = [];
	outbox.failFor = '';
});

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

let stylists = 0;

/** A booking with its own stylist and client, whose confirmation email added a calendar entry. */
async function bookWithEntry(options: { entry?: boolean; date?: string } = {}) {
	stylists += 1;
	const staffId = await createStaff(companyId, {
		name: `Alex ${stylists}`,
		title: '',
		email: '',
		phone: ''
	});
	await addStaffToLocation(companyId, staffId, locationId);
	const email = `${randomUUID()}@example.test`;
	const clientId = await createClient(companyId, {
		firstName: 'Jane',
		lastName: 'Doe',
		email,
		phone: '',
		preferences: '',
		allergies: 'Peanuts'
	});
	const input: BookingInput = {
		client: { id: clientId },
		staffId,
		serviceIds: [serviceId],
		date: options.date ?? DATE,
		time: '10:00',
		notes: 'Private note',
		confirmed: true
	};
	const result = await createAppointment(companyId, locationId, input);
	if (result.status !== 'saved') throw new Error(result.status);

	if (options.entry !== false) {
		const invite = await bookingInvite(companyId, result.id);
		await markEntryAdded(companyId, result.id, invite!.version);
	}
	return { id: result.id, input, email };
}

const emailsTo = (address: string) => outbox.sent.filter((email) => email.to === address);

async function calendarState(id: string) {
	const [row] = await withTenant(companyId, (tx) =>
		tx
			.select({
				sequence: appointment.calendarSequence,
				pending: appointment.calendarPending
			})
			.from(appointment)
			.where(eq(appointment.id, id))
	);
	return row;
}

describe('calendar entries', () => {
	it('invites with the booking details, and none of the notes', async () => {
		const { id } = await bookWithEntry({ entry: false });
		const invite = await bookingInvite(companyId, id);
		const file = invite!.calendar.content;

		expect(invite!.calendar.method).toBe('REQUEST');
		expect(file).toContain(`UID:${id}@`);
		expect(file).toContain('SEQUENCE:0');
		expect(file).toContain('SUMMARY:Cut at Glow');
		expect(file).toContain('DTSTART:20300108T100000Z');
		expect(file).toContain('DTEND:20300108T104500Z');
		expect(file).toContain('LOCATION:Downtown\\, 12 Main Street');
		expect(file).toContain('ORGANIZER;CN="Glow":mailto:hello@glow.test');
		expect(file).not.toContain('Private note');
		expect(file).not.toContain('Peanuts');
	});

	it('emails an update when the salon moves the appointment, once it has settled', async () => {
		const { id, input, email } = await bookWithEntry();
		await updateAppointment(companyId, id, { ...input, time: '11:00' });
		expect(await calendarState(id)).toEqual({ sequence: 0, pending: true });

		// Straight after the change, it might still be undone, so nothing goes yet.
		await sendCalendarUpdates(new Date());
		expect(emailsTo(email)).toEqual([]);

		await sendCalendarUpdates(later());
		await sendCalendarUpdates(later());
		const [update] = emailsTo(email);
		expect(emailsTo(email)).toHaveLength(1);
		expect(update!.subject).toBe('Your appointment at Glow has changed');
		expect(update!.text).toContain('Tuesday, January 8, 2030 at 11:00 AM');
		expect(update!.calendar?.method).toBe('REQUEST');
		expect(update!.calendar?.content).toContain('SEQUENCE:1');
		expect(update!.calendar?.content).toContain('DTSTART:20300108T110000Z');
		expect(await calendarState(id)).toEqual({ sequence: 1, pending: false });
	});

	it('sends nothing when a change is undone', async () => {
		const { id, input, email } = await bookWithEntry();
		await updateAppointment(companyId, id, { ...input, time: '11:00' });
		await updateAppointment(companyId, id, input);

		await sendCalendarUpdates(later());

		expect(emailsTo(email)).toEqual([]);
		expect(await calendarState(id)).toEqual({ sequence: 0, pending: false });
	});

	it('removes the entry when the appointment is cancelled', async () => {
		const { id, email } = await bookWithEntry();
		await setAppointmentStatus(companyId, id, 'cancelled');

		await sendCalendarUpdates(later());

		const [update] = emailsTo(email);
		expect(update!.subject).toBe('Your appointment at Glow is cancelled');
		expect(update!.text).toContain('call 555 0100');
		expect(update!.calendar?.method).toBe('CANCEL');
		expect(update!.calendar?.content).toContain('STATUS:CANCELLED');
		expect(update!.calendar?.content).toContain('SEQUENCE:1');
	});

	it('leaves alone appointments whose client has no entry', async () => {
		const { id, input, email } = await bookWithEntry({ entry: false });
		await updateAppointment(companyId, id, { ...input, time: '11:00' });

		await sendCalendarUpdates(later());

		expect(emailsTo(email)).toEqual([]);
		expect(await calendarState(id)).toEqual({ sequence: null, pending: false });
	});

	it('emails nothing for a past appointment', async () => {
		const { id, input, email } = await bookWithEntry({ date: '2025-01-08' });
		await updateAppointment(companyId, id, { ...input, time: '11:00' });

		await sendCalendarUpdates(later());

		expect(emailsTo(email)).toEqual([]);
		expect(await calendarState(id)).toEqual({ sequence: 1, pending: false });
	});

	it('tries again on the next run when the provider fails', async () => {
		const { id, input, email } = await bookWithEntry();
		await updateAppointment(companyId, id, { ...input, time: '11:00' });

		outbox.failFor = email;
		await sendCalendarUpdates(later());
		expect(await calendarState(id)).toEqual({ sequence: 0, pending: true });

		outbox.failFor = '';
		// The failed run updated the row, so the retry waits another minute.
		await sendCalendarUpdates(new Date(Date.now() + 4 * 60_000));
		expect(emailsTo(email)).toHaveLength(1);
		expect(await calendarState(id)).toEqual({ sequence: 1, pending: false });
	});

	it('holds back updates past the daily limit for one address, and sends them later', async () => {
		const { id, input, email } = await bookWithEntry();
		const taken = [];
		for (let i = 0; i < RECIPIENT_DAILY_LIMIT; i += 1)
			taken.push(await takeEmail(companyId, email));
		await updateAppointment(companyId, id, { ...input, time: '11:00' });

		await sendCalendarUpdates(later());
		expect(emailsTo(email)).toEqual([]);
		expect(await calendarState(id)).toEqual({ sequence: 0, pending: true });

		// Once there's room again, the update goes out.
		await releaseEmail(companyId, taken[0]!);
		await sendCalendarUpdates(new Date(Date.now() + 4 * 60_000));
		expect(emailsTo(email)).toHaveLength(1);
		expect(await calendarState(id)).toEqual({ sequence: 1, pending: false });
	});
});
