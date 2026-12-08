import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { completeAppointment, createAppointment } from '#lib/server/appointments.ts';
import { createClient, setClientArchived } from '#lib/server/clients.ts';
import { createCompany, listLocations } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { addStaffToLocation, createStaff, setStaffServices } from '#lib/server/staff.ts';
import { listClientsDueBack } from './due-back';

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
	const [place] = await listLocations(companyId);
	await createService(companyId, {
		name: 'Cut',
		category: '',
		priceMinor: 4000,
		durationMinutes: 30
	});
	const [cut] = await listServices(companyId);
	const staffId = await createStaff(companyId, { name: 'Sam', title: '', email: '', phone: '' });
	await addStaffToLocation(companyId, staffId, place!.id);
	await setStaffServices(companyId, staffId, [cut!.id]);

	const addClient = (firstName: string) =>
		createClient(companyId, {
			firstName,
			lastName: '',
			email: '',
			phone: '555 0100',
			preferences: '',
			allergies: ''
		});
	// Each booking gets its own hour, so the stylist is never double-booked.
	let hour = 8;
	const visit = async (clientId: string, date: string, complete: boolean) => {
		hour += 1;
		const result = await createAppointment(companyId, place!.id, {
			client: { id: clientId },
			staffId,
			serviceIds: [cut!.id],
			date,
			time: `${String(hour).padStart(2, '0')}:00`,
			notes: '',
			confirmed: true
		});
		if (result.status !== 'saved') throw new Error(result.status);
		if (complete) {
			await completeAppointment(
				companyId,
				result.id,
				[{ amountMinor: 4000, method: 'card' }],
				new Date('2031-01-01T00:00:00Z')
			);
		}
	};
	return { companyId, addClient, visit };
}

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

const NOW = new Date('2030-06-01T12:00:00Z');

describe('listClientsDueBack', () => {
	it('lists lapsed clients with nothing booked, most recently lapsed first', async () => {
		const salon = await createSalon();
		const lapsed = await salon.addClient('Lapsed');
		await salon.visit(lapsed, '2030-03-01', true);
		await salon.visit(lapsed, '2030-04-01', true);
		const longGone = await salon.addClient('LongGone');
		await salon.visit(longGone, '2029-06-01', true);
		const recent = await salon.addClient('Recent');
		await salon.visit(recent, '2030-05-20', true);
		const rebooked = await salon.addClient('Rebooked');
		await salon.visit(rebooked, '2030-01-01', true);
		await salon.visit(rebooked, '2030-06-10', false);
		const archived = await salon.addClient('Archived');
		await salon.visit(archived, '2030-01-01', true);
		await setClientArchived(salon.companyId, archived, true);
		// Never completed a visit, so there's nothing to come back to.
		const never = await salon.addClient('Never');
		await salon.visit(never, '2030-01-01', false);

		const rows = await listClientsDueBack(salon.companyId, 8, NOW);

		expect(rows.map((row) => row.firstName)).toEqual(['Lapsed', 'LongGone']);
		expect(rows[0]).toMatchObject({ visits: 2, timeZone: 'UTC' });
		expect(rows[0]?.lastStartsAt.toISOString()).toBe('2030-04-01T10:00:00.000Z');
	});

	it('uses the chosen number of weeks, and never another company’s clients', async () => {
		const salon = await createSalon();
		const client = await salon.addClient('Jane');
		await salon.visit(client, '2030-04-21', true);
		const other = await createSalon();

		expect(await listClientsDueBack(salon.companyId, 4, NOW)).toHaveLength(1);
		expect(await listClientsDueBack(salon.companyId, 6, NOW)).toHaveLength(0);
		expect(await listClientsDueBack(other.companyId, 4, NOW)).toHaveLength(0);
	});
});
