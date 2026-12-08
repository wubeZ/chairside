#!/usr/bin/env node
/**
 * Creates a demo company with realistic data, for showing the app. Re-running replaces it, and
 * touches nothing else. Dates are relative to today, so the dashboard always has something on.
 *
 * The demo password is public, so this refuses to run against anything but a local database,
 * unless DEMO_SEED_HOST names the database's host. That is only for the public demo, which runs
 * with DEMO_MODE=true so visitors can't change the shared login.
 *
 * Usage: npm run db:seed
 */
import { hash } from '@node-rs/argon2';
import { DateTime } from 'luxon';
import postgres from 'postgres';
import { DEMO_EMAIL, DEMO_PASSWORD } from '../src/lib/demo.ts';

const COMPANY_ID = '00000000-0000-4000-8000-00000000d3e0';
const OWNER_ID = 'demo-owner';
const EMAIL = DEMO_EMAIL;
const PASSWORD = DEMO_PASSWORD;
/** The public booking page is /book/glow-studio. */
const BOOKING_SLUG = 'glow-studio';
const ZONE = 'America/New_York';
const WEEKS_OF_HISTORY = 10;
const WEEKS_AHEAD = 2;

const url = process.env.DATABASE_ADMIN_URL;
if (!url) throw new Error('DATABASE_ADMIN_URL is not set');

const { hostname } = new URL(url);
const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
if (!isLocal && hostname !== process.env.DEMO_SEED_HOST) {
	throw new Error(`Refusing to seed demo data with a public password on ${hostname}`);
}

/** A repeatable sequence, so every seed produces the same data. */
function createRandom(seed) {
	let state = seed;
	return () => {
		state = (state * 1664525 + 1013904223) % 4294967296;
		return state / 4294967296;
	};
}

const random = createRandom(20261107);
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

const SERVICES = [
	['Dry cut', 'Cuts', 4550, 30],
	['Cut and blow dry', 'Cuts', 7000, 60],
	['Blow dry', 'Styling', 3500, 45],
	['Root touch-up', 'Colour', 8500, 90],
	['Balayage', 'Colour', 18000, 150],
	['Deep conditioning', 'Treatments', 3000, 30]
];

const STAFF = [
	['Sam Rivera', 'Senior stylist', 0],
	['Alex Kim', 'Colourist', 0],
	['Jo Park', 'Stylist', 1],
	['Riley Fox', 'Stylist', 1]
];

const FIRST_NAMES =
	'Jane Priya Sam Ana Lee Mia Omar Zoe Nia Ben Chloe Diego Emma Farah Grace Hugo Isla Jamal Kira Liam Maya Noah Olga Paul Rosa'.split(
		' '
	);
const LAST_NAMES =
	'Doe Shah Ng Lopez Wong Chen Ali Kerr Okafor Cohen Dubois Reyes Stone Rahman Bell Laurent Reid Carter Novak Walsh'.split(
		' '
	);

const sql = postgres(url, { max: 1, onnotice: () => {} });

try {
	const passwordHash = await hash(PASSWORD);

	await sql.begin(async (tx) => {
		// Replace any earlier demo, leaving every other company alone.
		await tx`delete from company where id = ${COMPANY_ID}`;
		await tx`delete from "user" where id = ${OWNER_ID}`;

		await tx`
			insert into "user" (id, name, email, email_verified)
			values (${OWNER_ID}, 'Demo Owner', ${EMAIL}, true)
		`;
		await tx`
			insert into account (id, account_id, provider_id, user_id, password)
			values ('demo-account', ${OWNER_ID}, 'credential', ${OWNER_ID}, ${passwordHash})
		`;
		await tx`
			insert into company (id, name, currency, locale, booking_enabled, booking_slug)
			values (${COMPANY_ID}, 'Glow Studio', 'USD', 'en-US', true, ${BOOKING_SLUG})
		`;
		await tx`
			insert into membership (company_id, user_id, role)
			values (${COMPANY_ID}, ${OWNER_ID}, 'owner')
		`;

		const locations = [];
		for (const [name, address] of [
			['Downtown', '12 Main Street'],
			['Uptown', '480 Park Avenue']
		]) {
			const [row] = await tx`
				insert into location (company_id, name, address, phone, time_zone, opening_hours)
				values (${COMPANY_ID}, ${name}, ${address}, '555 0100', ${ZONE}, ${tx.json(HOURS)})
				returning id
			`;
			locations.push(row.id);
		}

		const services = [];
		for (const [name, category, price, minutes] of SERVICES) {
			const [row] = await tx`
				insert into service (company_id, name, category, price_minor, duration_minutes)
				values (${COMPANY_ID}, ${name}, ${category}, ${price}, ${minutes})
				returning id
			`;
			services.push({ id: row.id, price, minutes });
		}

		const stylists = [];
		for (const [index, [name, title, locationIndex]] of STAFF.entries()) {
			const [row] = await tx`
				insert into staff (company_id, name, title, color_index)
				values (${COMPANY_ID}, ${name}, ${title}, ${index})
				returning id
			`;
			stylists.push({ id: row.id, locationId: locations[locationIndex] });
			await tx`
				insert into staff_location_hours (company_id, staff_id, location_id, hours)
				values (${COMPANY_ID}, ${row.id}, ${locations[locationIndex]}, ${tx.json(HOURS)})
			`;
			for (const service of services) {
				await tx`
					insert into staff_service (company_id, staff_id, service_id)
					values (${COMPANY_ID}, ${row.id}, ${service.id})
				`;
			}
		}

		const today = DateTime.now().setZone(ZONE).startOf('day');
		await tx`
			insert into staff_time_off (company_id, staff_id, start_date, end_date, note)
			values (
				${COMPANY_ID},
				${stylists[3].id},
				${today.plus({ days: 8 }).toISODate()},
				${today.plus({ days: 10 }).toISODate()},
				'Holiday'
			)
		`;

		const clients = [];
		for (let index = 0; index < 40; index += 1) {
			const firstName = pick(FIRST_NAMES);
			const lastName = pick(LAST_NAMES);
			const [row] = await tx`
				insert into client (company_id, first_name, last_name, email, phone, preferences, allergies)
				values (
					${COMPANY_ID},
					${firstName},
					${lastName},
					${`${firstName}.${lastName}.${index}@example.com`.toLowerCase()},
					${`555 01${String(index).padStart(2, '0')}`},
					${index % 5 === 0 ? 'Prefers morning appointments.' : ''},
					${index % 9 === 0 ? 'Sensitive to peroxide.' : ''}
				)
				returning id
			`;
			clients.push(row.id);
		}

		// Walk through each stylist's days, so appointments can never overlap.
		const firstDay = today.minus({ weeks: WEEKS_OF_HISTORY });
		const lastDay = today.plus({ weeks: WEEKS_AHEAD });
		const now = DateTime.now();

		for (const stylist of stylists) {
			for (let day = firstDay; day <= lastDay; day = day.plus({ days: 1 })) {
				if (day.weekday === 7) continue;

				let cursor = day.set({ hour: 9, minute: 30 });
				const closing = day.set({ hour: day.weekday === 6 ? 15 : 17 });

				while (cursor < closing) {
					const isToday = day.hasSame(today, 'day');
					// A fuller diary today and in the past than further ahead.
					if (!isToday && random() < (day > today ? 0.7 : 0.35)) {
						cursor = cursor.plus({ minutes: 45 });
						continue;
					}

					const service = pick(services);
					const end = cursor.plus({ minutes: service.minutes });
					if (end > closing) break;

					const isPast = end < now;
					const roll = random();
					const status = !isPast
						? 'booked'
						: roll < 0.05
							? 'no_show'
							: roll < 0.1
								? 'cancelled'
								: 'completed';

					const clientId = pick(clients);
					const [appointment] = await tx`
						insert into appointment
							(company_id, location_id, client_id, staff_id, starts_at, ends_at, status)
						values (
							${COMPANY_ID},
							${stylist.locationId},
							${clientId},
							${stylist.id},
							${cursor.toJSDate()},
							${end.toJSDate()},
							${status}
						)
						returning id
					`;
					await tx`
						insert into appointment_service
							(company_id, appointment_id, service_id, price_minor, duration_minutes)
						values (${COMPANY_ID}, ${appointment.id}, ${service.id}, ${service.price}, ${service.minutes})
					`;

					if (status === 'completed') {
						// Most pay the price; some get a small discount.
						const amount = random() < 0.85 ? service.price : Math.round(service.price * 0.9);
						const method = random() < 0.8 ? 'card' : 'cash';
						// About half leave a tip of 10 to 20 percent, in whole dollars.
						const tip =
							random() < 0.5 ? Math.round((amount * (0.1 + random() * 0.1)) / 100) * 100 : 0;
						// A few bigger bills are split: $20 in cash and the rest, with any tip, by card.
						const parts =
							amount > 4000 && random() < 0.1
								? [
										{ method: 'cash', amount: 2000, tip: 0 },
										{ method: 'card', amount: amount - 2000, tip }
									]
								: [{ method, amount, tip }];
						for (const part of parts) {
							await tx`
								insert into payment
									(company_id, appointment_id, amount_minor, tip_minor, currency, method, recorded_at)
								values (
									${COMPANY_ID},
									${appointment.id},
									${part.amount},
									${part.tip},
									'USD',
									${part.method},
									${end.toJSDate()}
								)
							`;
						}

						if (service.minutes >= 90) {
							await tx`
								insert into formula_note (company_id, client_id, staff_id, visit_date, formula, notes)
								values (
									${COMPANY_ID},
									${clientId},
									${stylist.id},
									${cursor.toISODate()},
									'7N + 8G (1:1), 20 vol, 35 min',
									'Happy with the result.'
								)
							`;
						}
					}

					cursor = end.plus({ minutes: 15 });
				}
			}
		}
	});

	console.log(`Demo company ready. Sign in with ${EMAIL} / ${PASSWORD}`);
	console.log(`Its online booking page is /book/${BOOKING_SLUG}`);
} finally {
	await sql.end();
}
