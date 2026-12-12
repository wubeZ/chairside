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
import { RECIPIENT_DAILY_LIMIT } from './email-limits';
import { sendDueReminders } from './reminder-emails';

type Email = { to: string; subject: string; text: string };

/** `failFor` makes the provider refuse emails to one address, as if it were down. */
const outbox = vi.hoisted(() => ({ sent: [] as Email[], failFor: '' }));

vi.mock('#lib/server/email.ts', () => ({
	canSendEmail: () => true,
	sendEmail: async (email: Email) => {
		if (email.to === outbox.failFor) throw new Error('Provider down');
		outbox.sent.push(email);
	}
}));

// Every appointment is at 10:00 UTC on this day. The salon sends reminders 24 hours ahead.
const DATE = '2030-01-08';
const STARTS = new Date(`${DATE}T10:00:00Z`);
const hoursBefore = (hours: number) => new Date(STARTS.getTime() - hours * 60 * 60 * 1000);

const companyIds: string[] = [];
const userIds: string[] = [];

async function createSalon(name: string, reminderEmailHours: number | null) {
	const ownerId = randomUUID();
	await db.insert(user).values({ id: ownerId, name: 'O', email: `${ownerId}@example.test` });
	userIds.push(ownerId);
	const companyId = await createCompany(ownerId, {
		name,
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Main Street',
		timeZone: 'UTC'
	});
	companyIds.push(companyId);
	await withTenant(companyId, async (tx) => {
		await tx.update(company).set({ reminderEmailHours });
		await tx.update(location).set({ address: '1 Main Street', phone: '+1 555 010 0199' });
	});

	await createService(companyId, {
		name: 'Cut',
		category: 'C',
		priceMinor: 100,
		durationMinutes: 30
	});
	const serviceId = (await listServices(companyId))[0]!.id;
	const locationId = (await listLocations(companyId))[0]!.id;
	async function addClient(fields: { email: string; emailReminders?: boolean }) {
		return createClient(companyId, {
			firstName: 'Jane',
			lastName: 'Doe',
			phone: '',
			preferences: '',
			allergies: 'Peanuts',
			emailReminders: true,
			...fields
		});
	}

	let nextStylist = 0;
	/** Each booking gets its own stylist, so the same time never clashes. */
	async function book(clientId: string, overrides: Partial<BookingInput> = {}) {
		nextStylist += 1;
		const stylist = await createStaff(companyId, {
			name: `Sam ${nextStylist}`,
			title: '',
			email: '',
			phone: ''
		});
		await addStaffToLocation(companyId, stylist, locationId);
		const input: BookingInput = {
			client: { id: clientId },
			staffId: stylist,
			serviceIds: [serviceId],
			date: DATE,
			time: '10:00',
			notes: 'Private note',
			confirmed: true,
			...overrides
		};
		const result = await createAppointment(companyId, locationId, input);
		if (result.status !== 'saved') throw new Error(result.status);
		return { id: result.id, input };
	}

	return { companyId, addClient, book };
}

const emailsTo = (address: string) => outbox.sent.filter((email) => email.to === address);

async function emailedAt(companyId: string, appointmentId: string) {
	const [row] = await withTenant(companyId, (tx) =>
		tx
			.select({ at: appointment.reminderEmailedAt })
			.from(appointment)
			.where(eq(appointment.id, appointmentId))
	);
	return row?.at ?? null;
}

let salon: Awaited<ReturnType<typeof createSalon>>;

beforeAll(async () => {
	salon = await createSalon('Glow', 24);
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

describe('reminder emails', () => {
	it('emails a due reminder once, with the details and none of the notes', async () => {
		const address = `${randomUUID()}@example.test`;
		const { id } = await salon.book(await salon.addClient({ email: address }));

		await sendDueReminders(hoursBefore(30));
		expect(emailsTo(address)).toEqual([]);

		await sendDueReminders(hoursBefore(20));
		await sendDueReminders(hoursBefore(19));

		const [email] = emailsTo(address);
		expect(emailsTo(address)).toHaveLength(1);
		expect(email!.subject).toBe('Reminder: your appointment at Glow on Tuesday, January 8, 2030');
		expect(email!.text).toContain('Hi Jane,');
		expect(email!.text).toContain('Cut');
		expect(email!.text).toContain('Tuesday, January 8, 2030 at 10:00 AM, with Sam 1');
		expect(email!.text).toContain('Main Street, 1 Main Street');
		expect(email!.text).toContain('call +1 555 010 0199');
		expect(email!.text).not.toContain('Private note');
		expect(email!.text).not.toContain('Peanuts');
		expect(await emailedAt(salon.companyId, id)).toEqual(hoursBefore(20));
	});

	it('skips clients without an email or who opted out, and appointments that are not booked', async () => {
		const opted = `${randomUUID()}@example.test`;
		const cancelledFor = `${randomUUID()}@example.test`;
		const noEmail = await salon.book(await salon.addClient({ email: '' }));
		await salon.book(await salon.addClient({ email: opted, emailReminders: false }));
		const cancelled = await salon.book(await salon.addClient({ email: cancelledFor }));
		await setAppointmentStatus(salon.companyId, cancelled.id, 'cancelled');

		await sendDueReminders(hoursBefore(20));

		expect(emailsTo(opted)).toEqual([]);
		expect(emailsTo(cancelledFor)).toEqual([]);
		expect(await emailedAt(salon.companyId, noEmail.id)).toBeNull();
	});

	it('skips an appointment that has already started', async () => {
		const address = `${randomUUID()}@example.test`;
		await salon.book(await salon.addClient({ email: address }), { date: '2030-01-09' });

		await sendDueReminders(new Date('2030-01-09T10:01:00Z'));

		expect(emailsTo(address)).toEqual([]);
	});

	it('skips an appointment booked inside the reminder window', async () => {
		const address = `${randomUUID()}@example.test`;
		const { id } = await salon.book(await salon.addClient({ email: address }));
		await withTenant(salon.companyId, (tx) =>
			tx
				.update(appointment)
				.set({ createdAt: hoursBefore(5) })
				.where(eq(appointment.id, id))
		);

		await sendDueReminders(hoursBefore(2));

		expect(emailsTo(address)).toEqual([]);
	});

	it('sends again after the appointment moves', async () => {
		const address = `${randomUUID()}@example.test`;
		const { id, input } = await salon.book(await salon.addClient({ email: address }));
		await sendDueReminders(hoursBefore(20));
		expect(emailsTo(address)).toHaveLength(1);

		const moved = await updateAppointment(salon.companyId, id, { ...input, time: '11:00' });
		expect(moved.status).toBe('saved');
		expect(await emailedAt(salon.companyId, id)).toBeNull();

		await sendDueReminders(hoursBefore(19));
		expect(emailsTo(address)).toHaveLength(2);
		expect(emailsTo(address)[1]!.text).toContain('at 11:00 AM');
	});

	it('tries again on the next run when the provider fails', async () => {
		const address = `${randomUUID()}@example.test`;
		const { id } = await salon.book(await salon.addClient({ email: address }));

		outbox.failFor = address;
		await sendDueReminders(hoursBefore(20));
		expect(emailsTo(address)).toEqual([]);
		expect(await emailedAt(salon.companyId, id)).toBeNull();

		outbox.failFor = '';
		await sendDueReminders(hoursBefore(19));
		expect(emailsTo(address)).toHaveLength(1);
	});

	it('sends nothing for a salon with reminder emails off', async () => {
		const quiet = await createSalon('Quiet', null);
		const address = `${randomUUID()}@example.test`;
		const { id } = await quiet.book(await quiet.addClient({ email: address }));

		await sendDueReminders(hoursBefore(1));

		expect(emailsTo(address)).toEqual([]);
		expect(await emailedAt(quiet.companyId, id)).toBeNull();
	});
	it('holds back reminders past the daily limit for one address', async () => {
		const busy = await createSalon('Busy', 24);
		const address = `${randomUUID()}@example.test`;
		const clientId = await busy.addClient({ email: address });
		const ids = [];
		for (let i = 0; i < RECIPIENT_DAILY_LIMIT + 1; i += 1) ids.push((await busy.book(clientId)).id);

		await sendDueReminders(hoursBefore(20));

		expect(emailsTo(address)).toHaveLength(RECIPIENT_DAILY_LIMIT);
		// The one held back isn't marked emailed, so staff can still send it by hand.
		const emailed = await Promise.all(ids.map((id) => emailedAt(busy.companyId, id)));
		expect(emailed.filter((at) => at === null)).toHaveLength(1);
	});
});
