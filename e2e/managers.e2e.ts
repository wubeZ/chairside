import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
	acceptConfirmations,
	confirmEmail,
	chooseLocation,
	createOwner,
	emailedLink,
	expectNoViolations,
	PASSWORD,
	uniqueEmail
} from './helpers';

const DAY = '2030-02-04';
const ORIGIN = 'http://localhost:4173';

async function addService(page: Page, name: string) {
	await page.goto('/services/new');
	await page.getByLabel('Service name').fill(name);
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill('40');
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');
}

async function addLocation(page: Page, name: string) {
	await page.goto('/settings/locations/new');
	await page.getByLabel('Location name').fill(name);
	await page.getByLabel('Time zone').selectOption('Europe/Paris');
	await page.getByRole('button', { name: 'Create location' }).click();
	await expect(page).toHaveURL('/settings/locations');
}

/** Adds a stylist at one location, and returns their staff page. */
async function addStylist(page: Page, name: string, locationName: string) {
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill(name);
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
	await page.getByRole('button', { name: `Add to ${locationName}` }).click();
	await expect(page.getByRole('button', { name: `Remove from ${locationName}` })).toBeVisible();
	return page.url();
}

/** Books a new client at the active location, and returns the appointment's page. */
async function book(page: Page, client: string, stylist: string, time: string) {
	await page.goto('/calendar/new');
	await page.waitForLoadState('networkidle');
	const [firstName, lastName] = client.split(' ') as [string, string];
	await page.getByLabel('New client').check();
	await page.getByLabel('First name').fill(firstName);
	await page.getByLabel('Last name').fill(lastName);
	await page.getByLabel(/Dry cut/).check();
	await page.getByLabel('Stylist').selectOption({ label: stylist });
	await page.getByLabel('Date').fill(DAY);
	await page.getByLabel('Start time').fill(time);
	await page.getByRole('button', { name: 'Book appointment' }).click();
	const anyway = page.getByRole('button', { name: 'Book anyway' });
	await expect(anyway.or(page.getByRole('link', { name: 'Week', exact: true }))).toBeVisible();
	if (await anyway.isVisible()) await anyway.click();
	await page.getByRole('link', { name: new RegExp(client) }).click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
	return page.url();
}

test('a manager runs only the locations they were given', async ({ page, browser }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Manager Salon', 'Downtown');
	await addService(page, 'Dry cut');
	const samsPage = await addStylist(page, 'Sam Rivera', 'Downtown');
	const downtownVisit = await book(page, 'Jane Doe', 'Sam Rivera', '10:00');

	await addLocation(page, 'Uptown');
	const alexsPage = await addStylist(page, 'Alex Kim', 'Uptown');
	await page.goto('/dashboard');
	await chooseLocation(page, { label: 'Uptown' });
	const uptownVisit = await book(page, 'Priya Shah', 'Alex Kim', '11:00');

	// The owner invites a manager for Downtown only.
	const email = uniqueEmail('manager');
	await page.goto('/settings/team');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Role').selectOption('manager');
	await page.getByRole('button', { name: 'Send invitation' }).click();
	await expect(page.getByText('Choose at least one location for a manager.')).toBeVisible();
	await page.getByRole('checkbox', { name: 'Downtown' }).check();
	await page.getByRole('button', { name: 'Send invitation' }).click();
	await expect(page.getByRole('row', { name: new RegExp(email) })).toContainText(
		'Manager · Downtown'
	);

	const context = await browser.newContext({ baseURL: ORIGIN });
	const manager = await context.newPage();
	await acceptConfirmations(manager);
	await manager.goto(await emailedLink(email));
	await expect(manager.getByText(/You've been invited to manage Downtown/)).toBeVisible();
	await manager.getByLabel('Your name').fill('Morgan Lee');
	await manager.getByLabel('Password').fill(PASSWORD);
	await manager.getByRole('button', { name: 'Create account and join' }).click();
	await confirmEmail(manager, email);
	await expect(manager).toHaveURL('/dashboard');

	// No services or settings, and only their own location to choose.
	const nav = manager.getByRole('navigation', { name: 'Main' });
	await expect(nav.getByRole('link', { name: 'Services' })).toHaveCount(0);
	await expect(nav.getByRole('link', { name: 'Team' })).toHaveCount(0);
	await expect(manager.getByLabel('Location', { exact: true })).toHaveCount(0);
	await expectNoViolations(manager, 'manager dashboard');

	await manager.goto(`/calendar?date=${DAY}&view=day`);
	await expect(manager.getByRole('link', { name: /Jane Doe/ })).toBeVisible();
	await expect(manager.getByText('Priya Shah')).toHaveCount(0);
	await expectNoViolations(manager, 'manager calendar');

	// They change their own location's appointments, and can't see the other's.
	await manager.goto(downtownVisit);
	await expect(manager.getByRole('heading', { name: 'Reschedule or change' })).toBeVisible();
	expect((await manager.goto(uptownVisit))?.status()).toBe(404);

	for (const path of ['/services', '/settings/team', '/settings/company', '/clients/import']) {
		await manager.goto(path);
		await expect(manager).toHaveURL('/dashboard');
	}

	// The server refuses another location's changes, not just the page.
	const headers = { origin: ORIGIN, accept: 'application/json' };
	const uptownId = uptownVisit.split('/').at(-1)!;
	for (const [url, form] of [
		[`${uptownVisit}?/setStatus`, { status: 'cancelled' }],
		[`${uptownVisit}?/complete`, { card: '40', tipMethod: 'card' }],
		[
			`/calendar?/move`,
			{ id: uptownId, staffId: alexsPage.split('/').at(-1)!, date: DAY, time: '12:00' }
		],
		[`${alexsPage}?/addTimeOff`, { startDate: DAY, endDate: DAY }]
	] as const) {
		expect((await manager.request.post(url, { form, headers })).status()).toBe(404);
	}
	// Nor will it show another location's free times.
	await page.goto('/settings/locations');
	const uptownEdit = await page.getByRole('link', { name: 'Edit Uptown' }).getAttribute('href');
	const freeTimes = new URLSearchParams({
		location: uptownEdit!.split('/').at(-1)!,
		staff: alexsPage.split('/').at(-1)!,
		date: DAY,
		// Any well-formed ID: the location is refused before the service is looked up.
		service: randomUUID()
	});
	expect((await manager.request.get(`/calendar/free-times?${freeTimes}`)).status()).toBe(404);
	expect(
		(
			await manager.request.post(`${samsPage}?/setActive`, { form: { isActive: 'false' }, headers })
		).status()
	).toBe(403);

	// Their staff list has Sam, who works at Downtown, but not Alex.
	await manager.goto('/staff');
	await expect(manager.getByRole('link', { name: 'Sam Rivera' })).toBeVisible();
	await expect(manager.getByText('Alex Kim')).toHaveCount(0);
	expect((await manager.goto(alexsPage))?.status()).toBe(404);

	await manager.goto(samsPage);
	await expect(manager.getByRole('button', { name: 'Remove from Downtown' })).toBeVisible();
	await expect(manager.getByRole('button', { name: /Uptown/ })).toHaveCount(0);
	await expect(manager.getByRole('button', { name: 'Deactivate staff member' })).toHaveCount(0);
	await expectNoViolations(manager, 'manager staff page');

	// The owner moves the manager to Uptown, which applies on their next request.
	await page.goto('/settings/team');
	const row = page.getByRole('row', { name: /Morgan Lee/ });
	await row.locator('summary', { hasText: 'Locations' }).click();
	await row.getByRole('checkbox', { name: 'Downtown' }).uncheck();
	await row.getByRole('checkbox', { name: 'Uptown' }).check();
	await row.getByRole('button', { name: 'Save locations' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Locations saved.' })).toBeVisible();

	await manager.goto(`/calendar?date=${DAY}&view=day`);
	await expect(manager.getByRole('link', { name: /Priya Shah/ })).toBeVisible();
	await expect(manager.getByText('Jane Doe')).toHaveCount(0);
	expect((await manager.goto(downtownVisit))?.status()).toBe(404);
});
