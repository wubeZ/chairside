import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createCompany } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { createAppointment } from '#lib/server/appointments.ts';
import { createClient } from '#lib/server/clients.ts';
import { listLocations } from '#lib/server/company.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { addStaffToLocation, createStaff, setStaffServices } from '#lib/server/staff.ts';
import {
	findBookingCompany,
	getFreeTimes,
	getBookingSettings,
	updateBookingSettings,
	type BookingSettingsInput
} from './online-booking';

const userIds: string[] = [];
const companyIds: string[] = [];

async function createSalon() {
	const ownerId = randomUUID();
	await db.insert(user).values({ id: ownerId, name: 'O', email: `${ownerId}@example.test` });
	userIds.push(ownerId);
	const companyId = await createCompany(ownerId, {
		name: 'Salon',
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Main',
		timeZone: 'UTC'
	});
	companyIds.push(companyId);
	return companyId;
}

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

const settings = (change: Partial<BookingSettingsInput> = {}): BookingSettingsInput => ({
	enabled: true,
	slug: `salon-${randomUUID().slice(0, 8)}`,
	minNoticeMinutes: 120,
	maxDaysAhead: 56,
	cancelCutoffHours: 24,
	serviceIds: [],
	staffIds: [],
	...change
});

describe('online booking settings', () => {
	it('saves the rules, and the public lookup finds the salon only while booking is on', async () => {
		const companyId = await createSalon();
		const input = settings({ minNoticeMinutes: 60, maxDaysAhead: 14, cancelCutoffHours: 2 });

		expect(await updateBookingSettings(companyId, input)).toBe('saved');
		expect(await getBookingSettings(companyId)).toMatchObject({
			enabled: true,
			slug: input.slug,
			minNoticeMinutes: 60,
			maxDaysAhead: 14,
			cancelCutoffHours: 2
		});
		expect(await findBookingCompany(input.slug!)).toBe(companyId);

		await updateBookingSettings(companyId, { ...input, enabled: false });
		expect(await findBookingCompany(input.slug!)).toBeNull();
		expect(await findBookingCompany('no-such-salon')).toBeNull();
	});

	it('reports an address another salon already uses', async () => {
		const first = await createSalon();
		const second = await createSalon();
		const input = settings();

		expect(await updateBookingSettings(first, input)).toBe('saved');
		expect(await updateBookingSettings(second, { ...input })).toBe('slug_taken');
	});

	it('makes only the chosen services and stylists bookable online', async () => {
		const companyId = await createSalon();
		for (const name of ['Cut', 'Colour']) {
			await createService(companyId, { name, category: '', priceMinor: 100, durationMinutes: 30 });
		}
		const [colour, cut] = await listServices(companyId);
		const profile = { title: '', email: '', phone: '' };
		const sam = await createStaff(companyId, { name: 'Sam', ...profile });
		await createStaff(companyId, { name: 'Alex', ...profile });

		await updateBookingSettings(companyId, settings({ serviceIds: [cut!.id], staffIds: [sam] }));

		const saved = await getBookingSettings(companyId);
		expect(saved.services.map((row) => [row.name, row.bookableOnline])).toEqual([
			['Colour', false],
			['Cut', true]
		]);
		expect(colour?.name).toBe('Colour');
		expect(saved.stylists.map((row) => [row.name, row.bookableOnline])).toEqual([
			['Alex', false],
			['Sam', true]
		]);
	});

	it('can’t be switched on without an address', async () => {
		const companyId = await createSalon();
		await expect(
			updateBookingSettings(companyId, settings({ enabled: true, slug: null }))
		).rejects.toThrow();
	});
});

describe('getFreeTimes', () => {
	// Monday 2030-01-07, in a UTC location open 09:00 to 18:00.
	const MONDAY = '2030-01-07';
	const NOW = new Date('2030-01-06T12:00:00Z');

	async function createOpenSalon() {
		const companyId = await createSalon();
		const [place] = await listLocations(companyId);
		for (const [name, minutes] of [
			['Cut', 60],
			['Colour', 90]
		] as const) {
			await createService(companyId, {
				name,
				category: '',
				priceMinor: 100,
				durationMinutes: minutes
			});
		}
		const services = await listServices(companyId);
		const cut = services.find((row) => row.name === 'Cut')!.id;
		const colour = services.find((row) => row.name === 'Colour')!.id;
		const profile = { title: '', email: '', phone: '' };
		const sam = await createStaff(companyId, { name: 'Sam', ...profile });
		const alex = await createStaff(companyId, { name: 'Alex', ...profile });
		for (const person of [sam, alex]) await addStaffToLocation(companyId, person, place!.id);
		await setStaffServices(companyId, sam, [cut, colour]);
		await setStaffServices(companyId, alex, [cut]);
		await updateBookingSettings(
			companyId,
			settings({ minNoticeMinutes: 0, serviceIds: [cut, colour], staffIds: [sam, alex] })
		);
		const query = { locationId: place!.id, serviceIds: [cut], staffId: null, date: MONDAY };
		return { companyId, locationId: place!.id, cut, colour, sam, alex, query };
	}

	const free = async (companyId: string, query: Parameters<typeof getFreeTimes>[1]) =>
		(await getFreeTimes(companyId, query, NOW)).times;

	it('offers times for anyone who does the service, and hides booked ones', async () => {
		const salon = await createOpenSalon();
		const client = await createClient(salon.companyId, {
			firstName: 'Jane',
			lastName: '',
			email: '',
			phone: '',
			preferences: '',
			allergies: ''
		});
		// Sam is booked 10:00 to 11:00, so at 10:00 only Alex is free.
		await createAppointment(salon.companyId, salon.locationId, {
			client: { id: client },
			staffId: salon.sam,
			serviceIds: [salon.cut],
			date: MONDAY,
			time: '10:00',
			notes: '',
			confirmed: true
		});

		const times = await free(salon.companyId, salon.query);
		expect(times[0]?.time).toBe('09:00');
		expect(times.find((row) => row.time === '10:00')?.staffIds).toEqual([salon.alex]);

		const samOnly = await free(salon.companyId, { ...salon.query, staffId: salon.sam });
		expect(samOnly.map((row) => row.time)).not.toContain('10:00');
		expect(samOnly.map((row) => row.time)).toContain('11:00');
	});

	it('offers only stylists who do every chosen service', async () => {
		const salon = await createOpenSalon();
		const times = await free(salon.companyId, {
			...salon.query,
			serviceIds: [salon.cut, salon.colour]
		});
		expect(new Set(times.flatMap((row) => row.staffIds))).toEqual(new Set([salon.sam]));
		// 60 + 90 minutes has to end by 18:00.
		expect(times.at(-1)?.time).toBe('15:30');
	});

	it('leaves out services and stylists that aren’t bookable online', async () => {
		const salon = await createOpenSalon();
		await updateBookingSettings(
			salon.companyId,
			settings({ minNoticeMinutes: 0, serviceIds: [salon.cut], staffIds: [salon.sam] })
		);

		expect(await free(salon.companyId, { ...salon.query, serviceIds: [salon.colour] })).toEqual([]);
		const times = await free(salon.companyId, salon.query);
		expect(new Set(times.flatMap((row) => row.staffIds))).toEqual(new Set([salon.sam]));
	});

	it('applies the minimum notice from the settings', async () => {
		const salon = await createOpenSalon();
		await updateBookingSettings(
			salon.companyId,
			settings({ minNoticeMinutes: 1440, serviceIds: [salon.cut], staffIds: [salon.sam] })
		);
		const times = (
			await getFreeTimes(salon.companyId, salon.query, new Date('2030-01-07T08:00:00Z'))
		).times;
		expect(times).toEqual([]);
	});

	it('never sees another company’s stylists or bookings', async () => {
		const salon = await createOpenSalon();
		const other = await createOpenSalon();
		expect(await free(other.companyId, { ...other.query, staffId: salon.sam })).toEqual([]);
		expect(await free(salon.companyId, { ...salon.query, locationId: other.locationId })).toEqual(
			[]
		);
	});
});
