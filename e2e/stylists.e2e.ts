import { expect, test, type Page } from '@playwright/test';
import {
	acceptConfirmations,
	confirmEmail,
	createOwner,
	emailedLink,
	expectNoViolations,
	PASSWORD,
	uniqueEmail
} from './helpers';

const DAY = '2030-02-04';

async function addService(page: Page, name: string) {
	await page.goto('/services/new');
	await page.getByLabel('Service name').fill(name);
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill('40');
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');
}

async function addStylist(page: Page, name: string) {
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill(name);
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
	await page.getByRole('button', { name: 'Add to Downtown' }).click();
	await expect(page.getByRole('button', { name: 'Remove from Downtown' })).toBeVisible();
}

/** Books a new client with a stylist, and returns the appointment's page. */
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

test('a stylist signs in to their own schedule and nothing else', async ({ page, browser }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Stylist Salon');
	await addService(page, 'Dry cut');
	await addStylist(page, 'Sam Rivera');
	await addStylist(page, 'Alex Kim');
	const samsUrl = await book(page, 'Jane Doe', 'Sam Rivera', '10:00');
	const alexsUrl = await book(page, 'Priya Shah', 'Alex Kim', '11:00');

	// The owner invites Sam as a stylist, linked to Sam's staff record.
	const email = uniqueEmail('stylist');
	await page.goto('/settings/team');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Role').selectOption('stylist');
	await page.getByLabel('Staff member').selectOption({ label: 'Sam Rivera' });
	await page.getByRole('button', { name: 'Send invitation' }).click();
	await expect(page.getByRole('row', { name: new RegExp(email) })).toContainText(
		'Stylist · Sam Rivera'
	);

	const context = await browser.newContext({ baseURL: 'http://localhost:4173' });
	const stylist = await context.newPage();
	await stylist.goto(await emailedLink(email));
	await expect(stylist.getByText("You've been invited as a stylist")).toBeVisible();
	await stylist.getByLabel('Your name').fill('Sam Rivera');
	await stylist.getByLabel('Password').fill(PASSWORD);
	await stylist.getByRole('button', { name: 'Create account and join' }).click();
	await confirmEmail(stylist, email);
	await expect(stylist).toHaveURL('/calendar');

	// Only the calendar, with only Sam's column and appointments, and no booking or dragging.
	const nav = stylist.getByRole('navigation', { name: 'Main' });
	await expect(nav.getByRole('link')).toHaveText(['Calendar']);
	await expect(stylist.getByRole('button', { name: /Search/ })).toHaveCount(0);
	await stylist.goto(`/calendar?date=${DAY}&view=day`);
	await expect(stylist.getByRole('link', { name: /Jane Doe/ })).toBeVisible();
	await expect(stylist.getByText('Priya Shah')).toHaveCount(0);
	await expect(stylist.getByText('Alex Kim')).toHaveCount(0);
	await expect(stylist.getByRole('link', { name: 'New appointment' })).toHaveCount(0);
	await expect(stylist.getByRole('link', { name: /^Book / })).toHaveCount(0);
	await expectNoViolations(stylist, 'stylist calendar');

	// Other pages send them back to the calendar, and someone else's appointment doesn't exist.
	for (const path of ['/dashboard', '/clients', '/reports', '/settings/team', '/calendar/new']) {
		await stylist.goto(path);
		await expect(stylist).toHaveURL('/calendar');
	}
	expect((await stylist.goto(alexsUrl))?.status()).toBe(404);

	// The server refuses changes, not just the page.
	const headers = { origin: 'http://localhost:4173', accept: 'application/json' };
	for (const [url, form] of [
		[`${samsUrl}?/setStatus`, { status: 'cancelled' }],
		[`${samsUrl}?/complete`, { card: '40', tipMethod: 'card' }],
		[`/calendar?/move`, { id: samsUrl.split('/').at(-1)!, date: DAY, time: '12:00' }]
	] as const) {
		expect((await stylist.request.post(url, { form, headers })).status()).toBe(403);
	}
	const exported = await stylist.request.get('/clients/export.csv', { maxRedirects: 0 });
	expect(exported.status()).toBe(303);

	// Their own appointment shows the visit and notes, but no payment or changes.
	await stylist.goto(samsUrl);
	await stylist.waitForLoadState('networkidle');
	await expect(stylist.getByRole('heading', { name: 'Jane Doe' })).toBeVisible();
	await expect(stylist.getByRole('button', { name: /record payment/i })).toHaveCount(0);
	await expect(stylist.getByRole('button', { name: 'Cancel appointment' })).toHaveCount(0);
	await expect(stylist.getByRole('heading', { name: 'Reschedule or change' })).toHaveCount(0);
	await expect(stylist.getByText('No notes for this client yet.')).toBeVisible();
	await stylist.getByLabel('Formula', { exact: true }).fill('7N + 8G (1:1), 20 vol');
	await stylist.getByRole('button', { name: 'Add note' }).click();
	await expect(stylist.getByRole('status').filter({ hasText: 'Note added.' })).toBeVisible();
	await expect(stylist.getByText('7N + 8G (1:1), 20 vol')).toBeVisible();
	await expectNoViolations(stylist, 'stylist appointment');

	// The owner sees the note, by Sam, on the client's record.
	await page.goto(samsUrl);
	await page.getByRole('link', { name: 'Jane Doe' }).click();
	await expect(page.getByText('7N + 8G (1:1), 20 vol')).toBeVisible();

	// Removing Sam's login signs them out straight away.
	await page.goto('/settings/team');
	await page.getByRole('button', { name: 'Remove Sam Rivera' }).click();
	await expect(page.getByRole('row', { name: /Sam Rivera/ })).toHaveCount(0);
	await stylist.goto('/calendar');
	await expect(stylist).toHaveURL('/login');
});

test('a stylist invitation needs a staff member', async ({ page }) => {
	await createOwner(page, 'Staffless Salon');
	await page.goto('/settings/team');
	await page.getByLabel('Email').fill(uniqueEmail('stylist'));
	await page.getByLabel('Role').selectOption('stylist');
	await page.getByRole('button', { name: 'Send invitation' }).click();
	await expect(page.getByText('Choose the staff member this login is for.')).toBeVisible();
});
