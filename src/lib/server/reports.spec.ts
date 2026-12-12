import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { defaultOpeningHours } from '#lib/opening-hours.ts';
import {
	completeAppointment,
	createAppointment,
	setAppointmentStatus
} from '#lib/server/appointments.ts';
import { createClient } from '#lib/server/clients.ts';
import { createCompany, createLocation, listLocations } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { createService, listServices, updateService } from '#lib/server/services.ts';
import type { PaymentPart } from '#lib/server/payments.ts';
import { addStaffToLocation, createStaff } from '#lib/server/staff.ts';
import { getDashboard, getReport, revenueSeries, withStylistRatios } from './reports';

const userIds: string[] = [];
const companyIds: string[] = [];

async function createChain() {
	const ownerId = randomUUID();
	await db.insert(user).values({ id: ownerId, name: 'O', email: `${ownerId}@example.test` });
	userIds.push(ownerId);

	const companyId = await createCompany(ownerId, {
		name: 'Chain',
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
	const tokyo = places.find((row) => row.name === 'Tokyo')!.id;
	const honolulu = places.find((row) => row.name === 'Honolulu')!.id;

	await createService(companyId, {
		name: 'Cut',
		category: 'C',
		priceMinor: 4000,
		durationMinutes: 30
	});
	await createService(companyId, {
		name: 'Colour',
		category: 'C',
		priceMinor: 9000,
		durationMinutes: 60
	});
	const services = await listServices(companyId);
	const cut = services.find((row) => row.name === 'Cut')!.id;
	const colour = services.find((row) => row.name === 'Colour')!.id;

	const profile = { title: '', email: '', phone: '' };
	const sam = await createStaff(companyId, { name: 'Sam', ...profile });
	const alex = await createStaff(companyId, { name: 'Alex', ...profile });
	for (const person of [sam, alex]) {
		await addStaffToLocation(companyId, person, tokyo);
		await addStaffToLocation(companyId, person, honolulu);
	}

	const person = (firstName: string, allergies = '') =>
		createClient(companyId, {
			firstName,
			lastName: '',
			email: '',
			phone: '',
			preferences: '',
			allergies
		});

	return { companyId, tokyo, honolulu, cut, colour, sam, alex, person };
}

type Chain = Awaited<ReturnType<typeof createChain>>;

async function visit(
	chain: Chain,
	options: {
		locationId: string;
		clientId: string;
		date: string;
		time?: string;
		staffId?: string;
		serviceIds?: string[];
		paid?: number;
		parts?: [PaymentPart, ...PaymentPart[]];
	}
) {
	const result = await createAppointment(chain.companyId, options.locationId, {
		client: { id: options.clientId },
		staffId: options.staffId ?? chain.sam,
		serviceIds: options.serviceIds ?? [chain.cut],
		date: options.date,
		time: options.time ?? '10:00',
		notes: '',
		confirmed: true
	});
	if (result.status !== 'saved') throw new Error(result.status);
	if (options.paid !== undefined || options.parts) {
		await completeAppointment(
			chain.companyId,
			result.id,
			options.parts ?? [{ amountMinor: options.paid ?? 0, method: 'card' }]
		);
	}
	return result.id;
}

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

describe('getReport', () => {
	let chain: Chain;
	const period = { from: '2026-02-01', to: '2026-02-28', locationId: null };

	beforeAll(async () => {
		chain = await createChain();
		const jane = await chain.person('Jane');
		const sam = await chain.person('Sammy');
		const nia = await chain.person('Nia');

		// Jane visited before this period, so she's returning.
		await visit(chain, { locationId: chain.tokyo, clientId: jane, date: '2026-01-20', paid: 1111 });

		// Actual amounts deliberately differ from the 4000 and 9000 booked prices. Split between
		// card and cash, with a tip on each, so it's two payment rows for one visit.
		await visit(chain, {
			locationId: chain.tokyo,
			clientId: jane,
			date: '2026-02-02',
			serviceIds: [chain.cut, chain.colour],
			parts: [
				{ method: 'card', amountMinor: 8000, tipMinor: 1000 },
				{ method: 'cash', amountMinor: 4000, tipMinor: 500 }
			]
		});
		await visit(chain, { locationId: chain.tokyo, clientId: sam, date: '2026-02-03', paid: 3500 });
		await visit(chain, {
			locationId: chain.honolulu,
			clientId: nia,
			date: '2026-02-03',
			time: '12:00',
			staffId: chain.alex,
			paid: 4000
		});

		// None of these count as revenue.
		const noShow = await visit(chain, {
			locationId: chain.tokyo,
			clientId: sam,
			date: '2026-02-10'
		});
		await setAppointmentStatus(chain.companyId, noShow, 'no_show');
		const cancelled = await visit(chain, {
			locationId: chain.tokyo,
			clientId: sam,
			date: '2026-02-11'
		});
		await setAppointmentStatus(chain.companyId, cancelled, 'cancelled');
		await visit(chain, { locationId: chain.tokyo, clientId: sam, date: '2026-02-12' });
	});

	it('totals what was actually paid, in the period only', async () => {
		const { totals } = await getReport(chain.companyId, period);

		expect(totals.revenueMinor).toBe(12000 + 3500 + 4000);
		expect(totals.tipsMinor).toBe(1500);
		expect(totals.completed).toBe(3);
		expect(totals.averageMinor).toBe(Math.round(19500 / 3));
		expect(totals.noShows).toBe(1);
		expect(totals.cancelled).toBe(1);
		expect(totals.booked).toBe(1);
	});

	it('separates new and returning clients', async () => {
		const { totals } = await getReport(chain.companyId, period);

		expect(totals.newClients).toBe(2);
		expect(totals.returningClients).toBe(1);
	});

	it('counts a client as new in the period of their first visit', async () => {
		const { totals } = await getReport(chain.companyId, {
			...period,
			from: '2026-01-01',
			to: '2026-01-31'
		});

		expect(totals.newClients).toBe(1);
		expect(totals.returningClients).toBe(0);
	});

	it('filters by location', async () => {
		const report = await getReport(chain.companyId, { ...period, locationId: chain.honolulu });

		expect(report.totals.revenueMinor).toBe(4000);
		expect(report.totals.completed).toBe(1);
		expect(report.byStylist.map((row) => row.name)).toEqual(['Alex']);
		expect(report.topServices.map((row) => row.name)).toEqual(['Cut']);
	});

	it('always compares all locations, adding up to the company total', async () => {
		const report = await getReport(chain.companyId, { ...period, locationId: chain.honolulu });

		expect(report.byLocation).toMatchObject([
			{ name: 'Honolulu', completed: 1, revenueMinor: 4000 },
			{ name: 'Tokyo', completed: 2, revenueMinor: 15500 }
		]);
	});

	it('ranks stylists by revenue, with their tips kept apart', async () => {
		const { byStylist } = await getReport(chain.companyId, period);

		expect(byStylist).toMatchObject([
			{ name: 'Sam', completed: 2, revenueMinor: 15500, tipsMinor: 1500 },
			{ name: 'Alex', completed: 1, revenueMinor: 4000, tipsMinor: 0 }
		]);
	});

	it('ranks services by times performed, valued at their booked price', async () => {
		const { topServices } = await getReport(chain.companyId, period);

		expect(topServices).toMatchObject([
			{ name: 'Cut', performed: 3, valueMinor: 12000 },
			{ name: 'Colour', performed: 1, valueMinor: 9000 }
		]);
	});

	it('keeps booked prices after the menu price changes', async () => {
		await updateService(chain.companyId, chain.cut, {
			name: 'Cut',
			category: 'C',
			priceMinor: 9999,
			durationMinutes: 30
		});

		const { topServices } = await getReport(chain.companyId, period);

		expect(topServices[0]?.valueMinor).toBe(12000);
	});

	it('returns zeros, not nulls, for an empty period', async () => {
		const report = await getReport(chain.companyId, {
			from: '2020-01-01',
			to: '2020-01-31',
			locationId: null
		});

		expect(report.totals).toMatchObject({
			revenueMinor: 0,
			tipsMinor: 0,
			completed: 0,
			averageMinor: 0
		});
		expect(report.byLocation.every((row) => row.revenueMinor === 0)).toBe(true);
	});
});

describe('local dates', () => {
	it('counts each sale on the local date of its own location', async () => {
		const chain = await createChain();
		const jane = await chain.person('Jane');

		// Both are 2026-03-10 locally, but 2026-03-09 and 2026-03-11 in UTC.
		await visit(chain, {
			locationId: chain.tokyo,
			clientId: jane,
			date: '2026-03-10',
			time: '00:30',
			paid: 100
		});
		await visit(chain, {
			locationId: chain.honolulu,
			clientId: jane,
			date: '2026-03-10',
			time: '23:00',
			paid: 200
		});

		const report = await getReport(chain.companyId, {
			from: '2026-03-10',
			to: '2026-03-10',
			locationId: null
		});

		expect(report.totals.revenueMinor).toBe(300);
		expect(report.revenueByDay).toEqual([{ date: '2026-03-10', amountMinor: 300 }]);
	});
});

describe('getDashboard', () => {
	it('uses each location’s own today', async () => {
		const chain = await createChain();
		const jane = await chain.person('Jane');

		// At this moment it's 15 March in Tokyo, but still 14 March in Honolulu.
		const now = new Date('2026-03-14T20:00:00Z');
		await visit(chain, {
			locationId: chain.tokyo,
			clientId: jane,
			date: '2026-03-15',
			time: '09:00',
			paid: 500
		});
		await visit(chain, {
			locationId: chain.tokyo,
			clientId: jane,
			date: '2026-03-15',
			time: '15:00',
			serviceIds: [chain.colour]
		});
		await visit(chain, {
			locationId: chain.honolulu,
			clientId: jane,
			date: '2026-03-14',
			time: '14:00',
			staffId: chain.alex
		});
		// Today in Tokyo, but over by `now` and never marked complete.
		await visit(chain, {
			locationId: chain.tokyo,
			clientId: jane,
			date: '2026-03-15',
			time: '01:00'
		});
		// Tomorrow in Honolulu, so not today anywhere.
		await visit(chain, {
			locationId: chain.honolulu,
			clientId: jane,
			date: '2026-03-15',
			time: '14:00',
			staffId: chain.alex
		});

		const all = await getDashboard(chain.companyId, null, now);
		expect(all.revenueMinor).toBe(500);
		expect(all.total).toBe(4);
		expect(all.completed).toBe(1);
		expect(all.stillToCome).toBe(2);
		// The whole day, done and to come, in order of the actual moment rather than the local
		// clock: 09:00 in Tokyo and 14:00 the day before in Honolulu are the same instant.
		expect(all.today).toHaveLength(4);
		expect(all.today.map((row) => row.status).sort()).toEqual([
			'booked',
			'booked',
			'booked',
			'completed'
		]);
		expect(all.today.at(-1)).toMatchObject({ locationName: 'Tokyo', status: 'booked' });

		const tokyo = await getDashboard(chain.companyId, chain.tokyo, now);
		expect(tokyo.total).toBe(3);

		const honolulu = await getDashboard(chain.companyId, chain.honolulu, now);
		expect(honolulu.total).toBe(1);
		expect(honolulu.revenueMinor).toBe(0);
	});

	it('lists each visit’s services and flags clients with allergies', async () => {
		const chain = await createChain();
		const jane = await chain.person('Jane');
		const nia = await chain.person('Nia', 'Peroxide');
		const now = new Date('2026-03-14T20:00:00Z');
		await visit(chain, {
			locationId: chain.tokyo,
			clientId: jane,
			date: '2026-03-15',
			time: '10:00',
			serviceIds: [chain.colour, chain.cut]
		});
		await visit(chain, {
			locationId: chain.tokyo,
			clientId: nia,
			date: '2026-03-15',
			time: '12:00'
		});

		const { today } = await getDashboard(chain.companyId, chain.tokyo, now);
		expect(
			today.map((row) => [row.clientFirstName, row.serviceNames, row.clientHasAllergies])
		).toEqual([
			['Jane', 'Colour, Cut', false],
			['Nia', 'Cut', true]
		]);
	});

	it('shows what’s coming up when nothing is booked today', async () => {
		const chain = await createChain();
		const jane = await chain.person('Jane');
		// 14 March in Honolulu, 15 March in Tokyo.
		const now = new Date('2026-03-14T20:00:00Z');
		const later = await visit(chain, {
			locationId: chain.honolulu,
			clientId: jane,
			date: '2026-03-20',
			time: '11:00',
			staffId: chain.alex
		});
		const sooner = await visit(chain, {
			locationId: chain.honolulu,
			clientId: jane,
			date: '2026-03-16',
			time: '09:00',
			staffId: chain.alex
		});
		// In the past, so not coming up.
		await visit(chain, {
			locationId: chain.honolulu,
			clientId: jane,
			date: '2026-03-10',
			time: '09:00',
			staffId: chain.alex
		});

		const honolulu = await getDashboard(chain.companyId, chain.honolulu, now);
		expect(honolulu.today).toEqual([]);
		expect(honolulu.comingUp.map((row) => row.id)).toEqual([sooner, later]);
		expect(honolulu.comingUp[0]).toMatchObject({ source: 'staff', serviceNames: 'Cut' });

		// Tokyo has nothing coming up at all, because the bookings are elsewhere.
		expect((await getDashboard(chain.companyId, chain.tokyo, now)).comingUp).toEqual([]);

		// Once something is booked today, the day's list is enough.
		await visit(chain, {
			locationId: chain.honolulu,
			clientId: jane,
			date: '2026-03-14',
			time: '15:00',
			staffId: chain.alex
		});
		expect((await getDashboard(chain.companyId, chain.honolulu, now)).comingUp).toEqual([]);
	});
});

describe('revenueSeries', () => {
	it('includes days with no revenue', () => {
		const { granularity, points } = revenueSeries(
			[{ date: '2026-01-02', amountMinor: 500 }],
			'2026-01-01',
			'2026-01-03'
		);

		expect(granularity).toBe('day');
		expect(points).toEqual([
			{ date: '2026-01-01', amountMinor: 0 },
			{ date: '2026-01-02', amountMinor: 500 },
			{ date: '2026-01-03', amountMinor: 0 }
		]);
	});

	it('groups longer ranges by Monday-starting week', () => {
		const { granularity, points } = revenueSeries(
			[
				{ date: '2026-01-12', amountMinor: 100 },
				{ date: '2026-01-18', amountMinor: 200 },
				{ date: '2026-01-19', amountMinor: 400 }
			],
			'2026-01-05',
			'2026-03-31'
		);

		expect(granularity).toBe('week');
		expect(points.find((point) => point.date === '2026-01-12')?.amountMinor).toBe(300);
		expect(points.find((point) => point.date === '2026-01-19')?.amountMinor).toBe(400);
	});

	it('groups by Sunday-starting week when the company starts weeks on Sunday', () => {
		const { points } = revenueSeries(
			[
				{ date: '2026-01-17', amountMinor: 100 },
				{ date: '2026-01-18', amountMinor: 200 },
				{ date: '2026-01-24', amountMinor: 400 }
			],
			'2026-01-04',
			'2026-03-31',
			7
		);

		expect(points.find((point) => point.date === '2026-01-11')?.amountMinor).toBe(100);
		expect(points.find((point) => point.date === '2026-01-18')?.amountMinor).toBe(600);
	});

	it('groups a year by month, keeping every cent', () => {
		const byDay = [
			{ date: '2026-01-31', amountMinor: 1 },
			{ date: '2026-02-01', amountMinor: 2 },
			{ date: '2026-12-31', amountMinor: 4 }
		];

		const { granularity, points } = revenueSeries(byDay, '2026-01-01', '2026-12-31');

		expect(granularity).toBe('month');
		expect(points).toHaveLength(12);
		expect(points.reduce((sum, point) => sum + point.amountMinor, 0)).toBe(7);
	});
});

describe('withStylistRatios', () => {
	it('adds the average per visit and the share of revenue', () => {
		const rows = withStylistRatios(
			[
				{ name: 'Sam', completed: 3, revenueMinor: 10000 },
				{ name: 'Alex', completed: 0, revenueMinor: 0 }
			],
			10000
		);

		expect(rows[0]).toMatchObject({ averageMinor: 3333, share: 1 });
		expect(rows[1]).toMatchObject({ averageMinor: 0, share: 0 });
	});

	it('gives no share when there was no revenue at all', () => {
		expect(withStylistRatios([{ completed: 2, revenueMinor: 0 }], 0)[0]?.share).toBe(0);
	});
});
