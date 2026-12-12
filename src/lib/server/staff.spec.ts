import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createCompany, createLocation, listLocations, setLocationActive } from './company';
import { db } from './db/index';
import { company, user } from './db/schema';
import { withTenant } from './db/tenant';
import { createService, listServices } from './services';
import { addStaffMember, getStaffDetail, listStaff } from './staff';

const userIds: string[] = [];
const companyIds: string[] = [];

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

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
	await createService(companyId, {
		name: 'Cut',
		category: '',
		priceMinor: 100,
		durationMinutes: 30
	});
	const [place] = await listLocations(companyId);
	const [cut] = await listServices(companyId);
	return { companyId, placeId: place!.id, cutId: cut!.id, openingHours: place!.openingHours };
}

const profile = { name: 'Sam Rivera', title: '', email: '', phone: '' };

describe('addStaffMember', () => {
	it('adds someone at their locations, on its opening hours, with their services', async () => {
		const salon = await createSalon();

		const id = await addStaffMember(salon.companyId, profile, {
			locationIds: [salon.placeId],
			serviceIds: [salon.cutId]
		});

		const detail = await getStaffDetail(salon.companyId, id!);
		expect(detail?.serviceIds).toEqual([salon.cutId]);
		expect(detail?.hours).toEqual([
			expect.objectContaining({ locationId: salon.placeId, hours: salon.openingHours })
		]);
	});

	it('can add someone to no location and no services, to finish later', async () => {
		const salon = await createSalon();

		const id = await addStaffMember(salon.companyId, profile, { locationIds: [], serviceIds: [] });

		const detail = await getStaffDetail(salon.companyId, id!);
		expect(detail?.hours).toEqual([]);
		expect(detail?.serviceIds).toEqual([]);
	});

	it('refuses another company’s location or service, and adds nobody', async () => {
		const salon = await createSalon();
		const other = await createSalon();

		expect(
			await addStaffMember(salon.companyId, profile, {
				locationIds: [other.placeId],
				serviceIds: []
			})
		).toBeNull();
		expect(
			await addStaffMember(salon.companyId, profile, {
				locationIds: [salon.placeId],
				serviceIds: [other.cutId]
			})
		).toBeNull();
		expect(await listStaff(salon.companyId)).toEqual([]);
	});

	it('refuses an inactive location', async () => {
		const salon = await createSalon();
		await createLocation(salon.companyId, {
			name: 'Closed',
			timeZone: 'UTC',
			address: '',
			phone: '',
			openingHours: salon.openingHours,
			latitude: null,
			longitude: null
		});
		const closed = (await listLocations(salon.companyId)).find((row) => row.name === 'Closed');
		expect(await setLocationActive(salon.companyId, closed!.id, false)).toBe('ok');

		expect(
			await addStaffMember(salon.companyId, profile, {
				locationIds: [closed!.id],
				serviceIds: []
			})
		).toBeNull();
	});
});
