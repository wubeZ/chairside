#!/usr/bin/env node
/**
 * Fills a local database with one large salon company and many small ones, for checking how
 * the app performs with realistic amounts of data. Local databases only.
 *
 * Usage: DATABASE_ADMIN_URL=postgres://root:...@localhost:5432/salon_perf node scripts/seed-large.mjs
 * Sign in as large-owner@example.com with the password below. See docs/performance.md.
 */
import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { DateTime } from 'luxon';
import postgres from 'postgres';

const PASSWORD = 'a-long-test-password';
const url = process.env.DATABASE_ADMIN_URL;
if (!url) throw new Error('DATABASE_ADMIN_URL is not set');
const { hostname } = new URL(url);
if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
	throw new Error(`Refusing to seed test data on ${hostname}`);
}

function createRandom(seed) {
	let state = seed;
	return () => {
		state = (state * 1664525 + 1013904223) % 4294967296;
		return state / 4294967296;
	};
}
const random = createRandom(20261212);
const pick = (items) => items[Math.floor(random() * items.length)];

const WEEKDAY = { open: '09:00', close: '18:00' };
const HOURS = {
	mon: WEEKDAY,
	tue: WEEKDAY,
	wed: WEEKDAY,
	thu: { open: '09:00', close: '20:00' },
	fri: WEEKDAY,
	sat: { open: '10:00', close: '16:00' },
	sun: null
};
const CATEGORIES = ['Cuts', 'Styling', 'Colour', 'Treatments', 'Nails'];
const FIRST =
	'Jane Priya Sam Ana Lee Mia Omar Zoe Nia Ben Chloe Diego Emma Farah Grace Hugo Isla Jamal Kira Liam Maya Noah Olga Paul Rosa'.split(
		' '
	);
const LAST =
	'Doe Shah Ng Lopez Wong Chen Ali Kerr Okafor Cohen Dubois Reyes Stone Rahman Bell Laurent Reid Carter Novak Walsh'.split(
		' '
	);

const sql = postgres(url, { max: 4, onnotice: () => {} });

async function insert(table, rows) {
	for (let i = 0; i < rows.length; i += 2000) {
		await sql`insert into ${sql(table)} ${sql(rows.slice(i, i + 2000))}`;
	}
}

async function seedCompany({
	name,
	email,
	locations,
	stylistsPerLocation,
	services,
	clients,
	daysBack,
	daysAhead
}) {
	const userId = randomUUID();
	const companyId = randomUUID();
	await sql`insert into "user" (id, name, email, email_verified) values (${userId}, ${name + ' owner'}, ${email}, true)`;
	await sql`insert into account (id, account_id, provider_id, user_id, password)
		values (${randomUUID()}, ${userId}, 'credential', ${userId}, ${await hash(PASSWORD)})`;
	await sql`insert into company (id, name, currency, locale) values (${companyId}, ${name}, 'USD', 'en-US')`;
	await sql`insert into membership (company_id, user_id, role) values (${companyId}, ${userId}, 'owner')`;

	const locationRows = Array.from({ length: locations }, (_, i) => ({
		id: randomUUID(),
		company_id: companyId,
		name: `Location ${i + 1}`,
		address: `${i + 1} Main Street`,
		phone: '555 0100',
		time_zone: 'America/New_York',
		opening_hours: HOURS
	}));
	await insert('location', locationRows);

	const serviceRows = Array.from({ length: services }, (_, i) => ({
		id: randomUUID(),
		company_id: companyId,
		name: `Service ${i + 1}`,
		category: CATEGORIES[i % CATEGORIES.length],
		price_minor: 3000 + (i % 10) * 1500,
		duration_minutes: [30, 45, 60, 90, 120][i % 5]
	}));
	await insert('service', serviceRows);

	const staffRows = [];
	const hourRows = [];
	const staffServiceRows = [];
	for (const location of locationRows) {
		for (let s = 0; s < stylistsPerLocation; s += 1) {
			const id = randomUUID();
			staffRows.push({
				id,
				company_id: companyId,
				name: `${pick(FIRST)} ${pick(LAST)} ${staffRows.length + 1}`,
				title: 'Stylist',
				color_index: staffRows.length % 8,
				location
			});
			hourRows.push({
				company_id: companyId,
				staff_id: id,
				location_id: location.id,
				hours: HOURS
			});
			for (const service of serviceRows)
				staffServiceRows.push({ company_id: companyId, staff_id: id, service_id: service.id });
		}
	}
	await insert(
		'staff',
		staffRows.map(({ id, company_id, name, title, color_index }) => ({
			id,
			company_id,
			name,
			title,
			color_index
		}))
	);
	await insert('staff_location_hours', hourRows);
	await insert('staff_service', staffServiceRows);

	const clientRows = Array.from({ length: clients }, (_, i) => {
		const first = pick(FIRST);
		const last = pick(LAST);
		return {
			id: randomUUID(),
			company_id: companyId,
			first_name: first,
			last_name: last,
			email: `${first}.${last}.${i}@example.com`.toLowerCase(),
			phone: `555 ${String(i).padStart(6, '0')}`,
			preferences: '',
			allergies: ''
		};
	});
	await insert('client', clientRows);

	const zone = 'America/New_York';
	const today = DateTime.now().setZone(zone).startOf('day');
	const now = DateTime.now();
	const appointments = [];
	const lines = [];
	const payments = [];
	for (const stylist of staffRows) {
		for (
			let day = today.minus({ days: daysBack });
			day <= today.plus({ days: daysAhead });
			day = day.plus({ days: 1 })
		) {
			if (day.weekday === 7) continue;
			let cursor = day.set({ hour: 9 });
			const closing = day.set({ hour: day.weekday === 6 ? 16 : 18 });
			while (cursor < closing) {
				if (random() < (day > today ? 0.5 : 0.25)) {
					cursor = cursor.plus({ minutes: 30 });
					continue;
				}
				const service = pick(serviceRows);
				const end = cursor.plus({ minutes: service.duration_minutes });
				if (end > closing) break;
				const roll = random();
				const status =
					end > now ? 'booked' : roll < 0.04 ? 'no_show' : roll < 0.09 ? 'cancelled' : 'completed';
				const id = randomUUID();
				appointments.push({
					id,
					company_id: companyId,
					location_id: stylist.location.id,
					client_id: pick(clientRows).id,
					staff_id: stylist.id,
					starts_at: cursor.toJSDate(),
					ends_at: end.toJSDate(),
					status
				});
				lines.push({
					company_id: companyId,
					appointment_id: id,
					service_id: service.id,
					price_minor: service.price_minor,
					duration_minutes: service.duration_minutes
				});
				if (status === 'completed') {
					payments.push({
						company_id: companyId,
						appointment_id: id,
						amount_minor: service.price_minor,
						tip_minor: random() < 0.5 ? 500 : 0,
						currency: 'USD',
						method: random() < 0.8 ? 'card' : 'cash',
						recorded_at: end.toJSDate()
					});
				}
				cursor = end.plus({ minutes: 15 });
			}
		}
	}
	await insert('appointment', appointments);
	await insert('appointment_service', lines);
	await insert('payment', payments);
	return { appointments: appointments.length, payments: payments.length };
}

try {
	const large = await seedCompany({
		name: 'Large Salon',
		email: 'large-owner@example.com',
		locations: 5,
		stylistsPerLocation: 8,
		services: 30,
		clients: 8000,
		daysBack: 730,
		daysAhead: 28
	});
	console.log('Large Salon', large);
	for (let i = 1; i <= 30; i += 1) {
		await seedCompany({
			name: `Small Salon ${i}`,
			email: `small-owner-${i}@example.com`,
			locations: 1,
			stylistsPerLocation: 3,
			services: 10,
			clients: 400,
			daysBack: 365,
			daysAhead: 28
		});
	}
	console.log('30 small salons ready');
	await sql`analyze`;
} finally {
	await sql.end();
}
