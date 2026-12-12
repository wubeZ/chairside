import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createAppointment } from '#lib/server/appointments.ts';
import { createCompany, listLocations } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { addStaffToLocation, createStaff, setStaffServices } from '#lib/server/staff.ts';
import { bookOnline, updateBookingSettings } from './online-booking';

// A small limit, so the test doesn't need dozens of bookings.
vi.mock('$app/env/private', async (original) => ({
	...(await original<object>()),
	ONLINE_BOOKING_HOURLY_LIMIT: 2
}));

const NOW = new Date('2030-01-06T12:00:00Z');
const userIds: string[] = [];
const companyIds: string[] = [];

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

async function createOpenSalon() {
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

	const [place] = await listLocations(companyId);
	await createService(companyId, {
		name: 'Cut',
		category: '',
		priceMinor: 100,
		durationMinutes: 30
	});
	const [cut] = await listServices(companyId);
	const sam = await createStaff(companyId, { name: 'Sam', title: '', email: '', phone: '' });
	await addStaffToLocation(companyId, sam, place!.id);
	await setStaffServices(companyId, sam, [cut!.id]);
	await updateBookingSettings(companyId, {
		enabled: true,
		slug: `salon-${randomUUID().slice(0, 8)}`,
		minNoticeMinutes: 0,
		maxDaysAhead: 56,
		cancelCutoffHours: 24,
		serviceIds: [cut!.id],
		staffIds: [sam]
	});

	const request = (time: string) => ({
		locationId: place!.id,
		serviceIds: [cut!.id],
		staffId: null,
		date: '2030-01-07',
		time,
		firstName: 'Jane',
		lastName: '',
		email: `${randomUUID()}@example.com`,
		phone: '555 0100'
	});
	return { companyId, placeId: place!.id, sam, cutId: cut!.id, request };
}

describe('the hourly limit on online bookings', () => {
	it('turns away online bookings past the limit, but not bookings made by staff', async () => {
		const salon = await createOpenSalon();

		expect((await bookOnline(salon.companyId, salon.request('09:00'), NOW)).status).toBe('saved');
		expect((await bookOnline(salon.companyId, salon.request('10:00'), NOW)).status).toBe('saved');
		expect(await bookOnline(salon.companyId, salon.request('11:00'), NOW)).toEqual({
			status: 'busy'
		});

		const byStaff = await createAppointment(salon.companyId, salon.placeId, {
			client: { firstName: 'Walk', lastName: 'In', phone: '', email: '' },
			staffId: salon.sam,
			serviceIds: [salon.cutId],
			date: '2030-01-07',
			time: '12:00',
			notes: '',
			confirmed: true
		});
		expect(byStaff.status).toBe('saved');
	});

	it('counts each salon on its own', async () => {
		const busy = await createOpenSalon();
		const other = await createOpenSalon();
		await bookOnline(busy.companyId, busy.request('09:00'), NOW);
		await bookOnline(busy.companyId, busy.request('10:00'), NOW);

		expect((await bookOnline(other.companyId, other.request('09:00'), NOW)).status).toBe('saved');
	});
});
