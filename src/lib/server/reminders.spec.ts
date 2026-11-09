import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultOpeningHours } from '#lib/opening-hours.ts';
import {
	createAppointment,
	setAppointmentStatus,
	updateAppointment,
	type BookingInput
} from '#lib/server/appointments.ts';
import { createClient } from '#lib/server/clients.ts';
import { createCompany, createLocation, listLocations } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { addStaffToLocation, createStaff } from '#lib/server/staff.ts';
import { listReminders, setReminderSent } from './reminders';

const DATE = '2030-01-08';
const companyIds: string[] = [];
const userIds: string[] = [];

let companyId: string;
let tokyo: string;
let honolulu: string;
let booking: (overrides: Partial<BookingInput>) => BookingInput;

async function book(locationId: string, overrides: Partial<BookingInput> = {}) {
	const result = await createAppointment(companyId, locationId, booking(overrides));
	if (result.status !== 'saved') throw new Error(result.status);
	return result.id;
}

beforeAll(async () => {
	const ownerId = randomUUID();
	await db.insert(user).values({ id: ownerId, name: 'O', email: `${ownerId}@example.test` });
	userIds.push(ownerId);
	companyId = await createCompany(ownerId, {
		name: 'Salon',
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Tokyo',
		timeZone: 'Asia/Tokyo'
	});
	companyIds.push(companyId);
	await createLocation(companyId, {
		name: 'Honolulu',
		address: '',
		phone: '',
		timeZone: 'Pacific/Honolulu',
		openingHours: defaultOpeningHours()
	});
	const places = await listLocations(companyId);
	tokyo = places.find((row) => row.name === 'Tokyo')!.id;
	honolulu = places.find((row) => row.name === 'Honolulu')!.id;

	await createService(companyId, {
		name: 'Cut',
		category: 'C',
		priceMinor: 100,
		durationMinutes: 30
	});
	const serviceId = (await listServices(companyId))[0]!.id;
	const staffId = await createStaff(companyId, { name: 'Sam', title: '', email: '', phone: '' });
	await addStaffToLocation(companyId, staffId, tokyo);
	await addStaffToLocation(companyId, staffId, honolulu);
	const clientId = await createClient(companyId, {
		firstName: 'Jane',
		lastName: 'Doe',
		email: '',
		phone: '+1 555 010 0100',
		preferences: '',
		allergies: ''
	});

	booking = (overrides) => ({
		client: { id: clientId },
		staffId,
		serviceIds: [serviceId],
		date: DATE,
		time: '10:00',
		notes: '',
		confirmed: true,
		...overrides
	});
});

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

describe('listReminders', () => {
	it('uses each location’s own date, and only booked appointments', async () => {
		// 00:30 in Tokyo and 23:00 in Honolulu are both the 8th locally, but different UTC days.
		const early = await book(tokyo, { time: '00:30' });
		const late = await book(honolulu, { time: '23:00' });
		const cancelled = await book(tokyo, { time: '15:00' });
		await setAppointmentStatus(companyId, cancelled, 'cancelled');
		const nextDay = await book(tokyo, { date: '2030-01-09' });

		const ids = (await listReminders(companyId, DATE, null)).map((row) => row.id);

		expect(ids).toContain(early);
		expect(ids).toContain(late);
		expect(ids).not.toContain(cancelled);
		expect(ids).not.toContain(nextDay);

		const tokyoOnly = (await listReminders(companyId, DATE, tokyo)).map((row) => row.id);
		expect(tokyoOnly).toContain(early);
		expect(tokyoOnly).not.toContain(late);
	});

	it('marks a reminder sent and not sent', async () => {
		const id = await book(tokyo, { time: '12:00' });
		const sentAt = async () =>
			(await listReminders(companyId, DATE, tokyo)).find((row) => row.id === id)?.reminderSentAt;

		expect(await setReminderSent(companyId, id, true)).toBe(true);
		expect(await sentAt()).toBeInstanceOf(Date);
		await setReminderSent(companyId, id, false);
		expect(await sentAt()).toBeNull();
	});

	it('forgets a sent reminder when the appointment moves, but not for other changes', async () => {
		const id = await book(tokyo, { time: '13:00' });
		await setReminderSent(companyId, id, true);
		const sentAt = async (date = DATE) =>
			(await listReminders(companyId, date, tokyo)).find((row) => row.id === id)?.reminderSentAt;

		await updateAppointment(companyId, id, booking({ time: '13:00', notes: 'Bring photos' }));
		expect(await sentAt()).toBeInstanceOf(Date);

		await updateAppointment(companyId, id, booking({ date: '2030-01-10', time: '13:00' }));
		expect(await sentAt('2030-01-10')).toBeNull();
	});
});
