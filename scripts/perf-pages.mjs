#!/usr/bin/env node
/**
 * Times the main pages for the large salon that scripts/seed-large.mjs creates. Each page is
 * loaded six times, and the first load is dropped. Pass "all" to time the all-locations view;
 * otherwise the owner switches to one location first. See "Checking performance" in the README.
 *
 * Usage: node scripts/perf-pages.mjs [all]
 */
import { chromium } from 'playwright';
import postgres from 'postgres';

const BASE = 'http://localhost:4400';
const sql = postgres('postgres://root:mysecretpassword@localhost:5432/salon_perf', { max: 1 });
const [{ company_id }] =
	await sql`select company_id from membership m join "user" u on u.id = m.user_id where u.email = 'large-owner@example.com'`;
const [busiest] =
	await sql`select client_id, count(*) from appointment where company_id = ${company_id} group by 1 order by 2 desc limit 1`;
const [appt] =
	await sql`select id from appointment where company_id = ${company_id} and status = 'completed' order by starts_at desc limit 1`;
const [staffRow] = await sql`select id from staff where company_id = ${company_id} limit 1`;
const [loc] =
	await sql`select id from location where company_id = ${company_id} order by name limit 1`;
const [svc] =
	await sql`select id from service where company_id = ${company_id} order by name limit 1`;
await sql.end();

const today = new Date().toLocaleDateString('en-CA');
const year = new Date(Date.now() - 365 * 864e5).toLocaleDateString('en-CA');
const twoYears = new Date(Date.now() - 730 * 864e5).toLocaleDateString('en-CA');

const browser = await chromium.launch();
const page = await browser.newPage({ baseURL: BASE });
await page.goto('/login');
await page.getByLabel('Email').fill('large-owner@example.com');
await page.getByLabel('Password').fill('a-long-test-password');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.waitForURL('**/dashboard');
const all = process.argv[2] === 'all';
if (!all) {
	await page.request.post('/switch-location', {
		form: { locationId: loc.id, returnTo: '/dashboard' },
		headers: { origin: BASE }
	});
}
const nextWeek = new Date(Date.now() + 7 * 864e5).toLocaleDateString('en-CA');
const pages = [
	['Dashboard', '/dashboard'],
	['Calendar, day', `/calendar?date=${today}&view=day`],
	['Calendar, week', `/calendar?date=${today}&view=week`],
	['Clients, first page', '/clients'],
	['Clients, search "jane"', '/clients?q=jane'],
	['Client with most visits', `/clients/${busiest.client_id}`],
	['Appointment', `/calendar/${appt.id}`],
	['Reports, default period', '/reports'],
	['Reports, 1 year', `/reports?from=${year}&to=${today}`],
	['Reports, 2 years', `/reports?from=${twoYears}&to=${today}`],
	['Reminders', '/reminders'],
	['Staff member', `/staff/${staffRow.id}`],
	[
		'Free times, staff calendar',
		`/calendar/free-times?location=${loc.id}&staff=${staffRow.id}&date=${nextWeek}&service=${svc.id}`
	],
	['Public booking page', '/book/large-salon'],
	[
		'Public free times, anyone',
		`/book/large-salon?location=${loc.id}&service=${svc.id}&date=${nextWeek}`
	]
];

const results = [];
for (const [label, path] of pages) {
	const times = [];
	let status = 0;
	for (let i = 0; i < 6; i += 1) {
		const start = performance.now();
		const response = await page.request.get(path);
		await response.body();
		times.push(performance.now() - start);
		status = response.status();
	}
	times.shift(); // first request warms caches
	times.sort((a, b) => a - b);
	results.push({ label, path, status, median: Math.round(times[2]), worst: Math.round(times[4]) });
}
console.table(
	results.map(({ label, status, median, worst }) => ({ label, status, median, worst }))
);
await browser.close();
