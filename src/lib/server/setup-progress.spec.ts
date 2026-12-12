import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createAppointment } from '#lib/server/appointments.ts';
import { createClient } from '#lib/server/clients.ts';
import { createCompany, listLocations } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { updateBookingSettings } from '#lib/server/online-booking.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { addStaffToLocation, createStaff, setStaffServices } from '#lib/server/staff.ts';
import { getSetupProgress } from './setup-progress';

const userIds: string[] = [];
const companyIds: string[] = [];

async function createTestCompany() {
	const id = randomUUID();
	await db.insert(user).values({ id, name: 'Owner', email: `${id}@example.test` });
	userIds.push(id);
	const companyId = await createCompany(id, {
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

const doneSteps = async (companyId: string) =>
	(await getSetupProgress(companyId, { online: true })).steps
		.filter((s) => s.done)
		.map((s) => s.step);

describe('getSetupProgress', () => {
	it('ticks off each step as the company does it', async () => {
		const companyId = await createTestCompany();
		expect(await getSetupProgress(companyId, { online: true })).toMatchObject({
			complete: false
		});
		expect(await doneSteps(companyId)).toEqual([]);

		await createService(companyId, {
			name: 'Cut',
			category: 'Cuts',
			priceMinor: 4000,
			durationMinutes: 30
		});
		const [cut] = await listServices(companyId);
		expect(await doneSteps(companyId)).toEqual(['services']);

		// A stylist who works nowhere can't be booked yet, so doesn't count.
		const staffId = await createStaff(companyId, { name: 'Sam', title: '', email: '', phone: '' });
		expect(await doneSteps(companyId)).toEqual(['services']);
		const [place] = await listLocations(companyId);
		await addStaffToLocation(companyId, staffId, place!.id);
		await setStaffServices(companyId, staffId, [cut!.id]);
		expect(await doneSteps(companyId)).toEqual(['services', 'team']);

		await updateBookingSettings(companyId, {
			enabled: true,
			slug: `salon-${randomUUID().slice(0, 8)}`,
			minNoticeMinutes: 120,
			maxDaysAhead: 60,
			cancelCutoffHours: 24,
			serviceIds: [cut!.id],
			staffIds: [staffId]
		});
		expect(await doneSteps(companyId)).toEqual(['services', 'team', 'online']);

		const clientId = await createClient(companyId, {
			firstName: 'Jane',
			lastName: '',
			email: '',
			phone: '',
			preferences: '',
			allergies: ''
		});
		expect(await doneSteps(companyId)).toEqual(['services', 'team', 'online', 'clients']);

		await createAppointment(companyId, place!.id, {
			client: { id: clientId },
			staffId,
			serviceIds: [cut!.id],
			date: '2030-01-07',
			time: '10:00',
			notes: '',
			confirmed: true
		});
		expect(await getSetupProgress(companyId, { online: true })).toMatchObject({ complete: true });
	});

	it('does not count another company’s data', async () => {
		const done = await createTestCompany();
		await createService(done, { name: 'Cut', category: '', priceMinor: 1, durationMinutes: 30 });
		const fresh = await createTestCompany();

		expect(await doneSteps(fresh)).toEqual([]);
	});

	it('leaves out the online booking step for people who can’t change it', async () => {
		const companyId = await createTestCompany();
		const { steps } = await getSetupProgress(companyId, { online: false });
		expect(steps.map((entry) => entry.step)).toEqual(['services', 'team', 'clients', 'booking']);
	});
});
