import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultOpeningHours } from '#lib/opening-hours.ts';
import { createClient, setClientArchived } from '#lib/server/clients.ts';
import {
	createCompany,
	createLocation,
	listLocations,
	setLocationActive
} from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { appointment, company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { canSeeAppointment, listMemberLocations } from '#lib/server/access.ts';
import type { PaymentPart } from '#lib/server/payments.ts';
import { suggestFreeTimes } from '#lib/server/booking-free-times.ts';
import { dayBounds } from '#lib/server/time.ts';
import {
	createService,
	listServices,
	setServiceActive,
	updateService
} from '#lib/server/services.ts';
import {
	addStaffToLocation,
	addTimeOff,
	createStaff,
	setStaffActive,
	setStaffServices
} from '#lib/server/staff.ts';
import {
	completeAppointment,
	createAppointment,
	getAppointment,
	getCalendarData,
	getClientSummary,
	getDaySheet,
	moveAppointment,
	listClientAppointments,
	removePayment,
	setAppointmentStatus,
	updateAppointment,
	type BookingInput
} from './appointments';

const MONDAY = '2030-01-07';
const PAID: [PaymentPart] = [{ amountMinor: 4000, method: 'card' }];
const userIds: string[] = [];
const companyIds: string[] = [];

type Setup = Awaited<ReturnType<typeof createSetup>>;

async function createSetup(timeZone = 'Asia/Tokyo') {
	const ownerId = randomUUID();
	await db.insert(user).values({ id: ownerId, name: 'O', email: `${ownerId}@example.test` });
	userIds.push(ownerId);

	const companyId = await createCompany(ownerId, {
		name: 'Salon',
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Main',
		timeZone
	});
	companyIds.push(companyId);

	const [place] = await listLocations(companyId);
	const locationId = place!.id;

	await createService(companyId, {
		name: 'Cut',
		category: 'Cuts',
		priceMinor: 4000,
		durationMinutes: 30
	});
	await createService(companyId, {
		name: 'Colour',
		category: 'Colour',
		priceMinor: 9000,
		durationMinutes: 60
	});
	const services = await listServices(companyId);
	const cut = services.find((row) => row.name === 'Cut')!.id;
	const colour = services.find((row) => row.name === 'Colour')!.id;

	const profile = { title: '', email: '', phone: '' };
	const staffId = await createStaff(companyId, { name: 'Sam', ...profile });
	await addStaffToLocation(companyId, staffId, locationId);
	await setStaffServices(companyId, staffId, [cut, colour]);

	const clientId = await createClient(companyId, {
		firstName: 'Jane',
		lastName: 'Doe',
		email: '',
		phone: '',
		preferences: '',
		allergies: ''
	});

	const booking = (overrides: Partial<BookingInput> = {}): BookingInput => ({
		client: { id: clientId },
		staffId,
		serviceIds: [cut],
		date: MONDAY,
		time: '10:00',
		notes: '',
		confirmed: false,
		...overrides
	});

	return { companyId, locationId, staffId, clientId, cut, colour, booking };
}

async function book(setup: Setup, overrides: Partial<BookingInput> = {}) {
	const result = await createAppointment(
		setup.companyId,
		setup.locationId,
		setup.booking(overrides)
	);
	if (result.status !== 'saved') throw new Error(`Booking failed: ${result.status}`);
	return result.id;
}

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

describe('createAppointment', () => {
	let setup: Setup;

	beforeAll(async () => {
		setup = await createSetup();
	});

	it('stores the location’s local time as UTC, ending after the total duration', async () => {
		const id = await book(setup, { serviceIds: [setup.cut, setup.colour], time: '09:00' });

		const saved = await getAppointment(setup.companyId, id);
		expect(saved?.startsAt.toISOString()).toBe('2030-01-07T00:00:00.000Z');
		expect(saved?.endsAt.toISOString()).toBe('2030-01-07T01:30:00.000Z');
		expect(saved?.status).toBe('booked');
		expect(saved?.totalMinor).toBe(13000);
	});

	it('rejects a time skipped by daylight saving', async () => {
		const newYork = await createSetup('America/New_York');

		const result = await createAppointment(
			newYork.companyId,
			newYork.locationId,
			newYork.booking({ date: '2030-03-10', time: '02:30', confirmed: true })
		);

		expect(result.status).toBe('time_gap');
	});

	it('keeps the same local time either side of a daylight saving change', async () => {
		const paris = await createSetup('Europe/Paris');
		const before = await book(paris, { date: '2030-03-30', time: '10:00', confirmed: true });
		const after = await book(paris, { date: '2030-04-01', time: '10:00' });

		const utc = async (id: string) =>
			(await getAppointment(paris.companyId, id))?.startsAt.toISOString();
		expect(await utc(before)).toBe('2030-03-30T09:00:00.000Z');
		expect(await utc(after)).toBe('2030-04-01T08:00:00.000Z');
	});

	it('can create a new client as part of the booking, or neither', async () => {
		const own = await createSetup();
		const newClient = { firstName: 'Walk', lastName: 'In', phone: '555 0100' };

		const id = await book(own, { client: newClient });
		expect((await getAppointment(own.companyId, id))?.clientFirstName).toBe('Walk');

		// A blocked booking must not leave a stray client behind.
		const blocked = await createAppointment(
			own.companyId,
			own.locationId,
			own.booking({ client: { ...newClient, firstName: 'Stray' } })
		);
		expect(blocked.status).toBe('conflict');
		const names = await withTenant(own.companyId, (tx) =>
			tx.execute<{ first_name: string }>(sql`select first_name from client`)
		);
		expect(names.map((row) => row.first_name)).not.toContain('Stray');
	});

	it('refuses inactive or unknown stylists, services and locations, and archived clients', async () => {
		const own = await createSetup();
		const attempt = (overrides: Partial<BookingInput>) =>
			createAppointment(own.companyId, own.locationId, own.booking(overrides));

		expect((await attempt({ serviceIds: [randomUUID()] })).status).toBe('invalid');
		expect((await attempt({ staffId: randomUUID() })).status).toBe('invalid');
		expect((await attempt({ client: { id: randomUUID() } })).status).toBe('invalid');

		await setServiceActive(own.companyId, own.cut, false);
		expect((await attempt({})).status).toBe('invalid');
		await setServiceActive(own.companyId, own.cut, true);

		await setClientArchived(own.companyId, own.clientId, true);
		expect((await attempt({})).status).toBe('invalid');
		await setClientArchived(own.companyId, own.clientId, false);

		await setStaffActive(own.companyId, own.staffId, false);
		expect((await attempt({})).status).toBe('invalid');
	});
});

describe('double booking', () => {
	it('allows back-to-back appointments, but not overlapping ones', async () => {
		const setup = await createSetup();
		await book(setup, { time: '10:00' });

		const attempt = (time: string) =>
			createAppointment(setup.companyId, setup.locationId, setup.booking({ time }));

		expect((await attempt('10:00')).status).toBe('conflict');
		expect((await attempt('10:15')).status).toBe('conflict');
		expect((await attempt('09:45')).status).toBe('conflict');
		expect((await attempt('09:30')).status).toBe('saved');
		expect((await attempt('10:30')).status).toBe('saved');
	});

	it('lets only one of many simultaneous requests win', async () => {
		const setup = await createSetup();

		const results = await Promise.all(
			Array.from({ length: 20 }, () =>
				createAppointment(setup.companyId, setup.locationId, setup.booking())
			)
		);

		const statuses = results.map((result) => result.status);
		expect(statuses.filter((status) => status === 'saved')).toHaveLength(1);
		expect(statuses.filter((status) => status === 'conflict')).toHaveLength(19);
	});

	it('applies across the stylist’s locations, even in different time zones', async () => {
		const setup = await createSetup('Asia/Tokyo');
		await createLocation(setup.companyId, {
			name: 'Seoul',
			address: '',
			phone: '',
			timeZone: 'UTC',
			openingHours: defaultOpeningHours()
		});
		const second = (await listLocations(setup.companyId)).find((row) => row.name === 'Seoul')!.id;
		await addStaffToLocation(setup.companyId, setup.staffId, second);

		// 10:00 in Tokyo is 01:00 UTC, so they overlap despite different local times.
		await book(setup, { time: '10:00' });

		const clash = await createAppointment(
			setup.companyId,
			second,
			setup.booking({ time: '01:00', confirmed: true })
		);
		const free = await createAppointment(
			setup.companyId,
			second,
			setup.booking({ time: '10:00', confirmed: true })
		);

		expect(clash.status).toBe('conflict');
		expect(free.status).toBe('saved');
	});

	it('is enforced by the database itself, not just by the app', async () => {
		const setup = await createSetup();
		const id = await book(setup);
		const saved = await getAppointment(setup.companyId, id);

		await expect(
			withTenant(setup.companyId, (tx) =>
				tx.insert(appointment).values({
					companyId: setup.companyId,
					locationId: setup.locationId,
					clientId: setup.clientId,
					staffId: setup.staffId,
					startsAt: saved!.startsAt,
					endsAt: saved!.endsAt
				})
			)
		).rejects.toMatchObject({ cause: { code: '23P01' } });
	});

	it('does not block other stylists', async () => {
		const setup = await createSetup();
		const other = await createStaff(setup.companyId, {
			name: 'Alex',
			title: '',
			email: '',
			phone: ''
		});
		await book(setup);

		const result = await createAppointment(
			setup.companyId,
			setup.locationId,
			setup.booking({ staffId: other, confirmed: true })
		);

		expect(result.status).toBe('saved');
	});

	it.each(['cancelled', 'no_show'] as const)('frees the slot when %s', async (status) => {
		const setup = await createSetup();
		const past = '2026-01-12';
		const id = await book(setup, { date: past });
		await setAppointmentStatus(setup.companyId, id, status);

		const result = await createAppointment(
			setup.companyId,
			setup.locationId,
			setup.booking({ date: past })
		);

		expect(result.status).toBe('saved');
	});

	it('keeps the slot taken once completed', async () => {
		const setup = await createSetup();
		const past = '2026-01-12';
		const id = await book(setup, { date: past });
		await completeAppointment(setup.companyId, id, PAID);

		const result = await createAppointment(
			setup.companyId,
			setup.locationId,
			setup.booking({ date: past })
		);

		expect(result.status).toBe('conflict');
	});
});

describe('warnings', () => {
	it('warns about part-day time off only when the appointment overlaps it', async () => {
		const setup = await createSetup();
		await addTimeOff(setup.companyId, setup.staffId, {
			startDate: MONDAY,
			endDate: MONDAY,
			startTime: '14:00',
			endTime: '17:00',
			note: ''
		});

		const during = await createAppointment(
			setup.companyId,
			setup.locationId,
			setup.booking({ time: '13:45' })
		);
		expect(during).toEqual({ status: 'warnings', warnings: ['time_off'] });

		const before = await createAppointment(
			setup.companyId,
			setup.locationId,
			setup.booking({ time: '10:00' })
		);
		expect(before.status).toBe('saved');
	});

	it('warns about each problem, and books once confirmed', async () => {
		const setup = await createSetup();
		await addTimeOff(setup.companyId, setup.staffId, {
			startDate: MONDAY,
			endDate: MONDAY,
			startTime: null,
			endTime: null,
			note: ''
		});

		const warned = await createAppointment(
			setup.companyId,
			setup.locationId,
			setup.booking({ time: '20:00' })
		);
		expect(warned).toEqual({
			status: 'warnings',
			warnings: ['time_off', 'outside_staff_hours', 'outside_opening']
		});
		expect(await listClientAppointments(setup.companyId, setup.clientId)).toEqual([]);

		const confirmed = await createAppointment(
			setup.companyId,
			setup.locationId,
			setup.booking({ time: '20:00', confirmed: true })
		);
		expect(confirmed.status).toBe('saved');
	});

	it('checks for clashes first, since confirming can’t override one', async () => {
		const setup = await createSetup();
		await book(setup, { time: '20:00', confirmed: true });

		const result = await createAppointment(
			setup.companyId,
			setup.locationId,
			setup.booking({ time: '20:00' })
		);

		expect(result.status).toBe('conflict');
	});

	it('warns about services the stylist doesn’t perform', async () => {
		const setup = await createSetup();
		await setStaffServices(setup.companyId, setup.staffId, [setup.colour]);

		const result = await createAppointment(setup.companyId, setup.locationId, setup.booking());

		expect(result).toEqual({ status: 'warnings', warnings: ['service_not_performed'] });
	});
});

describe('updateAppointment', () => {
	it('reschedules, without clashing with itself', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00', serviceIds: [setup.colour] });

		// Overlaps its own old time, which is fine.
		const moved = await updateAppointment(
			setup.companyId,
			id,
			setup.booking({ time: '10:30', serviceIds: [setup.colour] })
		);
		expect(moved.status).toBe('saved');

		const saved = await getAppointment(setup.companyId, id);
		expect(saved?.startsAt.toISOString()).toBe('2030-01-07T01:30:00.000Z');
	});

	it('refuses to move onto another appointment', async () => {
		const setup = await createSetup();
		await book(setup, { time: '10:00' });
		const id = await book(setup, { time: '12:00' });

		const result = await updateAppointment(setup.companyId, id, setup.booking({ time: '10:00' }));

		expect(result.status).toBe('conflict');
		expect((await getAppointment(setup.companyId, id))?.startsAt.toISOString()).toBe(
			'2030-01-07T03:00:00.000Z'
		);
	});

	it('keeps captured prices for existing services, and uses current ones for new services', async () => {
		const setup = await createSetup();
		const id = await book(setup);
		const change = { category: 'x', durationMinutes: 120 };
		await updateService(setup.companyId, setup.cut, { name: 'Cut', priceMinor: 9999, ...change });

		const unchanged = await getAppointment(setup.companyId, id);
		expect(unchanged?.totalMinor).toBe(4000);
		expect(unchanged?.endsAt.getTime()).toBe(unchanged!.startsAt.getTime() + 30 * 60_000);

		await updateAppointment(
			setup.companyId,
			id,
			setup.booking({ serviceIds: [setup.cut, setup.colour] })
		);

		const updated = await getAppointment(setup.companyId, id);
		expect(updated?.totalMinor).toBe(4000 + 9000);
		expect(updated?.endsAt.getTime()).toBe(updated!.startsAt.getTime() + 90 * 60_000);
	});

	it('lets existing appointments keep things deactivated since booking', async () => {
		const setup = await createSetup();
		const id = await book(setup);
		await setServiceActive(setup.companyId, setup.cut, false);
		await setStaffActive(setup.companyId, setup.staffId, false, new Date('2031-01-01T00:00:00Z'));
		await setClientArchived(setup.companyId, setup.clientId, true);

		const result = await updateAppointment(setup.companyId, id, setup.booking({ time: '11:00' }));

		expect(result.status).toBe('saved');
	});

	it('only changes appointments that are still booked', async () => {
		const setup = await createSetup();
		const id = await book(setup);
		await setAppointmentStatus(setup.companyId, id, 'cancelled');

		const result = await updateAppointment(setup.companyId, id, setup.booking({ time: '11:00' }));

		expect(result.status).toBe('invalid');
	});
});

describe('setAppointmentStatus and completeAppointment', () => {
	const NOW = new Date('2030-01-07T02:00:00Z');

	it('won’t complete or no-show an appointment that hasn’t started', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '12:00' });

		expect(await completeAppointment(setup.companyId, id, PAID, NOW)).toBe('too_early');
		expect(await setAppointmentStatus(setup.companyId, id, 'no_show', NOW)).toBe('too_early');
		expect((await getAppointment(setup.companyId, id))?.payment).toBeNull();
		expect(await setAppointmentStatus(setup.companyId, id, 'cancelled', NOW)).toBe('ok');
	});

	it('records the payment with the company’s currency when completing', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });

		expect(
			await completeAppointment(setup.companyId, id, [{ amountMinor: 3500, method: 'cash' }], NOW)
		).toBe('ok');

		const saved = await getAppointment(setup.companyId, id);
		expect(saved?.status).toBe('completed');
		expect(saved?.payment).toMatchObject({
			amountMinor: 3500,
			tipMinor: 0,
			methods: ['cash'],
			currency: 'USD'
		});
	});

	it('records a bill split between methods, with the tip kept apart', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });

		await completeAppointment(
			setup.companyId,
			id,
			[
				{ method: 'card', amountMinor: 3000, tipMinor: 500 },
				{ method: 'cash', amountMinor: 1000 }
			],
			NOW
		);

		const saved = await getAppointment(setup.companyId, id);
		expect(saved?.payment).toMatchObject({
			amountMinor: 4000,
			tipMinor: 500,
			methods: ['cash', 'card'],
			parts: [
				{ method: 'cash', amountMinor: 1000, tipMinor: 0 },
				{ method: 'card', amountMinor: 3000, tipMinor: 500 }
			]
		});
		const [row] = await listClientAppointments(setup.companyId, setup.clientId);
		expect(row).toMatchObject({ paidMinor: 4000, tipMinor: 500, paidMethods: ['cash', 'card'] });

		await removePayment(setup.companyId, id);
		expect((await getAppointment(setup.companyId, id))?.payment).toBeNull();
	});

	it('won’t record the same method twice for one appointment', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });

		await expect(
			completeAppointment(
				setup.companyId,
				id,
				[
					{ method: 'card', amountMinor: 3000 },
					{ method: 'card', amountMinor: 1000 }
				],
				NOW
			)
		).rejects.toThrow();
		expect((await getAppointment(setup.companyId, id))?.status).toBe('booked');
	});

	it('refuses a negative tip', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });

		await expect(
			completeAppointment(
				setup.companyId,
				id,
				[{ method: 'card', amountMinor: 3000, tipMinor: -1 }],
				NOW
			)
		).rejects.toThrow();
	});

	it('won’t record a second payment', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });
		await completeAppointment(setup.companyId, id, PAID, NOW);

		expect(await completeAppointment(setup.companyId, id, PAID, NOW)).toBe('not_allowed');
	});

	it('won’t take a payment on a cancelled appointment or a no-show', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });
		await setAppointmentStatus(setup.companyId, id, 'no_show', NOW);

		expect(await completeAppointment(setup.companyId, id, PAID, NOW)).toBe('not_allowed');
	});

	it('won’t reopen a paid appointment until the payment is removed', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });
		await completeAppointment(setup.companyId, id, PAID, NOW);

		expect(await setAppointmentStatus(setup.companyId, id, 'booked', NOW)).toBe('has_payment');
		expect((await getAppointment(setup.companyId, id))?.status).toBe('completed');

		await removePayment(setup.companyId, id);
		const unpaid = await getAppointment(setup.companyId, id);
		expect(unpaid?.status).toBe('completed');
		expect(unpaid?.payment).toBeNull();

		// Either correct the payment, or reopen.
		expect(await completeAppointment(setup.companyId, id, PAID, NOW)).toBe('ok');
		await removePayment(setup.companyId, id);
		expect(await setAppointmentStatus(setup.companyId, id, 'booked', NOW)).toBe('ok');
	});

	it('moves only from booked, and back to booked', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });

		expect(await setAppointmentStatus(setup.companyId, id, 'booked', NOW)).toBe('not_allowed');
		expect(await setAppointmentStatus(setup.companyId, id, 'no_show', NOW)).toBe('ok');
		expect(await setAppointmentStatus(setup.companyId, id, 'cancelled', NOW)).toBe('not_allowed');
		expect(await setAppointmentStatus(setup.companyId, id, 'booked', NOW)).toBe('ok');
		expect(await setAppointmentStatus(setup.companyId, id, 'cancelled', NOW)).toBe('ok');
	});

	it('won’t reopen an appointment whose slot has since been taken', async () => {
		const setup = await createSetup();
		const id = await book(setup);
		await setAppointmentStatus(setup.companyId, id, 'cancelled');
		await book(setup);

		expect(await setAppointmentStatus(setup.companyId, id, 'booked')).toBe('conflict');
		expect((await getAppointment(setup.companyId, id))?.status).toBe('cancelled');
	});

	it('reports unknown appointments', async () => {
		const setup = await createSetup();

		expect(await setAppointmentStatus(setup.companyId, randomUUID(), 'cancelled')).toBe(
			'not_found'
		);
		expect(await completeAppointment(setup.companyId, randomUUID(), PAID)).toBe('not_found');
	});
});

describe('deactivating with upcoming appointments', () => {
	const BEFORE = new Date('2030-01-01T00:00:00Z');
	const AFTER = new Date('2030-02-01T00:00:00Z');

	it('blocks a stylist until the appointment is cancelled or has passed', async () => {
		const setup = await createSetup();
		const id = await book(setup);

		expect(await setStaffActive(setup.companyId, setup.staffId, false, BEFORE)).toBe(
			'has_bookings'
		);
		expect(await setStaffActive(setup.companyId, setup.staffId, false, AFTER)).toBe('ok');
		await setStaffActive(setup.companyId, setup.staffId, true, BEFORE);

		await setAppointmentStatus(setup.companyId, id, 'cancelled');
		expect(await setStaffActive(setup.companyId, setup.staffId, false, BEFORE)).toBe('ok');
	});

	it('blocks a location until the appointment is cancelled or has passed', async () => {
		const setup = await createSetup();
		await createLocation(setup.companyId, {
			name: 'Other',
			address: '',
			phone: '',
			timeZone: 'UTC',
			openingHours: defaultOpeningHours()
		});
		const id = await book(setup);

		expect(await setLocationActive(setup.companyId, setup.locationId, false, BEFORE)).toBe(
			'has_bookings'
		);
		expect(await setLocationActive(setup.companyId, setup.locationId, false, AFTER)).toBe('ok');
		await setLocationActive(setup.companyId, setup.locationId, true, BEFORE);

		await setAppointmentStatus(setup.companyId, id, 'cancelled');
		expect(await setLocationActive(setup.companyId, setup.locationId, false, BEFORE)).toBe('ok');
	});
});

describe('listClientAppointments', () => {
	it('returns all of a client’s appointments, newest first, across locations', async () => {
		const setup = await createSetup();
		await createLocation(setup.companyId, {
			name: 'Second',
			address: '',
			phone: '',
			timeZone: 'Asia/Tokyo',
			openingHours: defaultOpeningHours()
		});
		const second = (await listLocations(setup.companyId)).find((row) => row.name === 'Second')!.id;
		await addStaffToLocation(setup.companyId, setup.staffId, second);

		await book(setup, { date: '2030-01-07' });
		await createAppointment(setup.companyId, second, setup.booking({ date: '2030-01-08' }));

		const rows = await listClientAppointments(setup.companyId, setup.clientId);

		expect(rows.map((row) => row.locationName)).toEqual(['Second', 'Main']);
		expect(rows[0]).toMatchObject({ staffName: 'Sam', totalMinor: 4000, status: 'booked' });
	});
});

describe('getDaySheet', () => {
	it('groups the local day’s appointments by stylist, without cancellations', async () => {
		const setup = await createSetup();
		const profile = { title: '', email: '', phone: '' };
		const alex = await createStaff(setup.companyId, { name: 'Alex', ...profile });
		await addStaffToLocation(setup.companyId, alex, setup.locationId);
		await setStaffServices(setup.companyId, alex, [setup.cut, setup.colour]);
		const ana = await createClient(setup.companyId, {
			firstName: 'Ana',
			lastName: 'Lee',
			email: '',
			phone: '555 0100',
			preferences: '',
			allergies: 'Peroxide'
		});

		await book(setup, { time: '11:00' });
		await book(setup, { time: '09:00', serviceIds: [setup.cut, setup.colour] });
		await book(setup, { staffId: alex, client: { id: ana }, time: '10:00' });
		const cancelled = await book(setup, { time: '15:00' });
		await setAppointmentStatus(setup.companyId, cancelled, 'cancelled');
		// The next day in Tokyo, so not on this sheet.
		await book(setup, { date: '2030-01-08', time: '00:30', confirmed: true });

		const sheet = await getDaySheet(
			setup.companyId,
			setup.locationId,
			dayBounds(MONDAY, 'Asia/Tokyo')
		);

		expect(sheet.map((stylist) => stylist.name)).toEqual(['Alex', 'Sam']);
		expect(sheet[0]!.appointments[0]).toMatchObject({
			clientFirstName: 'Ana',
			clientPhone: '555 0100',
			clientAllergies: 'Peroxide'
		});
		expect(
			sheet[1]!.appointments.map((row) => row.services.map((line) => line.name).join(' + '))
		).toEqual(['Colour + Cut', 'Cut']);
	});

	it('shows nothing from another company', async () => {
		const setup = await createSetup();
		await book(setup);
		const other = await createSetup();

		expect(
			await getDaySheet(other.companyId, setup.locationId, dayBounds(MONDAY, 'Asia/Tokyo'))
		).toEqual([]);
	});
});

describe('getClientSummary', () => {
	it('counts completed visits and payments, and finds the last and next visits', async () => {
		const setup = await createSetup();
		// Monday 2030-01-07 in Tokyo; 10:00 there is 01:00 UTC.
		const after = new Date('2030-01-07T06:00:00Z');
		const first = await book(setup, { time: '10:00' });
		const second = await book(setup, { time: '11:00' });
		await completeAppointment(setup.companyId, first, PAID, after);
		// Split two ways with a tip: still one visit, and the tip isn't counted as spent.
		await completeAppointment(
			setup.companyId,
			second,
			[
				{ amountMinor: 1500, method: 'cash', tipMinor: 300 },
				{ amountMinor: 1000, method: 'other' }
			],
			after
		);
		const cancelled = await book(setup, { time: '13:00' });
		await setAppointmentStatus(setup.companyId, cancelled, 'cancelled', after);
		const upcoming = await book(setup, { date: '2030-01-09', time: '10:00' });
		await book(setup, { date: '2030-01-10', time: '10:00' });

		const summary = await getClientSummary(setup.companyId, setup.clientId, after);

		expect(summary.visits).toBe(2);
		expect(summary.spentMinor).toBe(6500);
		expect(summary.last?.startsAt.toISOString()).toBe('2030-01-07T02:00:00.000Z');
		expect(summary.next).toMatchObject({ id: upcoming, staffName: 'Sam' });
	});

	it('is empty for a new client, and for another company’s client', async () => {
		const setup = await createSetup();
		await book(setup);
		const other = await createSetup();

		const empty = { visits: 0, spentMinor: 0, last: null, next: null };
		expect(await getClientSummary(other.companyId, other.clientId)).toEqual(empty);
		expect(await getClientSummary(other.companyId, setup.clientId)).toEqual(empty);
	});
});

describe('buffers', () => {
	const colourWithBuffer = (setup: Setup, bufferMinutes: number) =>
		updateService(setup.companyId, setup.colour, {
			name: 'Colour',
			category: 'Colour',
			priceMinor: 9000,
			durationMinutes: 60,
			bufferMinutes
		});

	it('keeps the stylist blocked for the buffer after an appointment', async () => {
		const setup = await createSetup();
		await colourWithBuffer(setup, 15);
		// Colour from 10:00 to 11:00, then 15 minutes of cleanup.
		await book(setup, { time: '10:00', serviceIds: [setup.colour] });

		const attempt = (time: string) =>
			createAppointment(setup.companyId, setup.locationId, setup.booking({ time }));

		expect((await attempt('11:00')).status).toBe('conflict');
		expect((await attempt('11:10')).status).toBe('conflict');
		expect((await attempt('11:15')).status).toBe('saved');
	});

	it('uses the longest buffer of an appointment’s services, once', async () => {
		const setup = await createSetup();
		await colourWithBuffer(setup, 20);
		const id = await book(setup, { time: '10:00', serviceIds: [setup.cut, setup.colour] });

		const [row] = await withTenant(setup.companyId, (tx) =>
			tx
				.select({ endsAt: appointment.endsAt, blockedUntil: appointment.blockedUntil })
				.from(appointment)
				.where(eq(appointment.id, id))
		);
		// 30 + 60 minutes from 10:00 in Tokyo (01:00 UTC), then 20 minutes of buffer.
		expect(row?.endsAt.toISOString()).toBe('2030-01-07T02:30:00.000Z');
		expect(row?.blockedUntil.toISOString()).toBe('2030-01-07T02:50:00.000Z');
	});

	it('is enforced by the database too, which works out the end of the buffer itself', async () => {
		const setup = await createSetup();
		const insert = (startsAt: string, endsAt: string, bufferMinutes: number) =>
			withTenant(setup.companyId, (tx) =>
				tx.insert(appointment).values({
					companyId: setup.companyId,
					locationId: setup.locationId,
					clientId: setup.clientId,
					staffId: setup.staffId,
					startsAt: new Date(startsAt),
					endsAt: new Date(endsAt),
					bufferMinutes
				})
			);

		await insert('2030-02-01T10:00:00Z', '2030-02-01T11:00:00Z', 30);
		await expect(insert('2030-02-01T11:20:00Z', '2030-02-01T11:50:00Z', 0)).rejects.toThrow();
		await expect(insert('2030-02-01T11:30:00Z', '2030-02-01T12:00:00Z', 0)).resolves.toBeDefined();
	});

	it('applies the current buffer when an appointment is moved', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00', serviceIds: [setup.colour] });
		await book(setup, { time: '13:10' });
		await colourWithBuffer(setup, 15);

		// Colour from 12:00 to 13:00 would now need until 13:15, which the 13:10 booking takes.
		const moved = await updateAppointment(
			setup.companyId,
			id,
			setup.booking({ time: '12:00', serviceIds: [setup.colour] })
		);
		expect(moved.status).toBe('conflict');
	});
});

describe('moveAppointment', () => {
	it('moves the time, keeping the client, services and notes', async () => {
		const setup = await createSetup();
		const id = await book(setup, {
			time: '10:00',
			serviceIds: [setup.cut, setup.colour],
			notes: 'Bring the swatch book'
		});

		const result = await moveAppointment(setup.companyId, id, {
			staffId: setup.staffId,
			date: MONDAY,
			time: '13:00',
			confirmed: false
		});
		expect(result.status).toBe('saved');

		const moved = await getAppointment(setup.companyId, id);
		// 13:00 in Tokyo is 04:00 UTC.
		expect(moved?.startsAt.toISOString()).toBe('2030-01-07T04:00:00.000Z');
		expect(moved?.clientId).toBe(setup.clientId);
		expect(moved?.notes).toBe('Bring the swatch book');
		expect(moved?.services.map((line) => line.serviceId).sort()).toEqual(
			[setup.cut, setup.colour].sort()
		);
	});

	it('won’t move an appointment that isn’t booked', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });
		await completeAppointment(setup.companyId, id, PAID, new Date('2030-01-07T05:00:00Z'));

		const move = { staffId: setup.staffId, date: MONDAY, time: '13:00', confirmed: true };
		expect((await moveAppointment(setup.companyId, id, move)).status).toBe('invalid');
	});
});

describe('free time suggestions', () => {
	// Before 2030 in Tokyo, so the whole of MONDAY is still ahead.
	const now = new Date('2029-12-31T00:00:00Z');
	const suggest = (setup: Setup, overrides: { serviceIds?: string[]; excludeId?: string } = {}) =>
		suggestFreeTimes(
			setup.companyId,
			{
				locationId: setup.locationId,
				staffId: setup.staffId,
				serviceIds: [setup.cut],
				date: MONDAY,
				...overrides
			},
			'en-US',
			now
		).then((times) => times.map((slot) => slot.time));

	it('keeps to the stylist’s hours and steps around their appointments', async () => {
		const setup = await createSetup();
		await book(setup, { time: '10:00' });

		const times = await suggest(setup);
		expect(times[0]).toBe('09:00');
		// A 30 minute cut has to end by 18:00.
		expect(times.at(-1)).toBe('17:30');
		// 09:45 would run into the 10:00 cut, and 10:00 and 10:15 are taken.
		expect(times).toContain('09:30');
		expect(times).not.toContain('09:45');
		expect(times).not.toContain('10:00');
		expect(times).not.toContain('10:15');
		expect(times).toContain('10:30');
	});

	it('needs room for every chosen service', async () => {
		const setup = await createSetup();
		await book(setup, { time: '11:00' });

		const times = await suggest(setup, { serviceIds: [setup.cut, setup.colour] });
		// Ninety minutes from 09:30 would run into 11:00.
		expect(times).toContain('09:30');
		expect(times).not.toContain('09:45');
		expect(times.at(-1)).toBe('16:30');
	});

	it('leaves out the appointment being moved', async () => {
		const setup = await createSetup();
		const id = await book(setup, { time: '10:00' });

		expect(await suggest(setup, { excludeId: id })).toContain('10:00');
	});

	it('suggests nothing for an inactive service', async () => {
		const setup = await createSetup();
		await setServiceActive(setup.companyId, setup.cut, false);

		expect(await suggest(setup)).toEqual([]);
	});

	it('formats the times in the company’s locale', async () => {
		const setup = await createSetup();
		const [first] = await suggestFreeTimes(
			setup.companyId,
			{
				locationId: setup.locationId,
				staffId: setup.staffId,
				serviceIds: [setup.cut],
				date: MONDAY
			},
			'en-US',
			now
		);
		expect(first).toEqual({ time: '09:00', label: '9:00 AM' });
	});
});

describe('calendar data', () => {
	it('flags clients with allergies without sending the allergies themselves', async () => {
		const setup = await createSetup();
		const ana = await createClient(setup.companyId, {
			firstName: 'Ana',
			lastName: 'Lee',
			email: '',
			phone: '',
			preferences: '',
			allergies: 'Peroxide'
		});
		const flagged = await book(setup, { client: { id: ana }, time: '10:00' });
		const plain = await book(setup, { time: '12:00' });

		const day = { ...dayBounds(MONDAY, 'Asia/Tokyo'), firstDate: MONDAY, lastDate: MONDAY };
		const { appointments } = await getCalendarData(setup.companyId, setup.locationId, day);
		const byId = new Map(appointments.map((row) => [row.id, row]));
		expect(byId.get(flagged)?.clientHasAllergies).toBe(true);
		expect(byId.get(plain)?.clientHasAllergies).toBe(false);
		expect(JSON.stringify(appointments)).not.toContain('Peroxide');
	});
});

describe('a stylist’s own view', () => {
	it('shows only their column and appointments, at the locations they work at', async () => {
		const setup = await createSetup();
		const alex = await createStaff(setup.companyId, {
			name: 'Alex',
			title: '',
			email: '',
			phone: ''
		});
		await addStaffToLocation(setup.companyId, alex, setup.locationId);
		await setStaffServices(setup.companyId, alex, [setup.cut]);
		await createLocation(setup.companyId, {
			name: 'Elsewhere',
			address: '',
			phone: '',
			timeZone: 'Asia/Tokyo',
			openingHours: defaultOpeningHours()
		});
		const mine = await book(setup, { time: '10:00' });
		const theirs = await book(setup, { staffId: alex, time: '10:00' });

		const day = { ...dayBounds(MONDAY, 'Asia/Tokyo'), firstDate: MONDAY, lastDate: MONDAY };
		const own = await getCalendarData(setup.companyId, setup.locationId, day, setup.staffId);
		expect(own.assigned.map((person) => person.name)).toEqual(['Sam']);
		expect(own.appointments.map((row) => row.id)).toEqual([mine]);
		const everyone = await getCalendarData(setup.companyId, setup.locationId, day);
		expect(everyone.appointments.map((row) => row.id).sort()).toEqual([mine, theirs].sort());

		const sam = {
			companyId: setup.companyId,
			role: 'stylist' as const,
			staffId: setup.staffId,
			locationIds: null
		};
		const owner = {
			companyId: setup.companyId,
			role: 'owner' as const,
			staffId: null,
			locationIds: null
		};
		expect((await listMemberLocations(sam)).map((row) => row.name)).toEqual(['Main']);
		expect(await listMemberLocations(owner)).toHaveLength(2);
		expect(canSeeAppointment(sam, { staffId: setup.staffId, locationId: setup.locationId })).toBe(
			true
		);
		expect(canSeeAppointment(sam, { staffId: alex, locationId: setup.locationId })).toBe(false);
		expect(canSeeAppointment(owner, { staffId: alex, locationId: setup.locationId })).toBe(true);
	});
});
