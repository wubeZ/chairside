import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { createCompany } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { createStaff } from '#lib/server/staff.ts';
import {
	findBookingCompany,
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
