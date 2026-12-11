import { expect, test, type Browser, type Page } from '@playwright/test';
import {
	acceptConfirmations,
	confirmEmail,
	createOwner,
	emailedLink,
	PASSWORD,
	signOut,
	uniqueEmail
} from './helpers';

async function addClient(page: Page, allergies = 'Peroxide') {
	await page.goto('/clients/new');
	await page.getByLabel('First name').fill('Jane');
	await page.getByLabel('Last name').fill('Doe');
	await page.getByLabel('Email', { exact: true }).fill('jane@example.com');
	await page.getByLabel('Allergies and sensitivities').fill(allergies);
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
	await page.waitForLoadState('networkidle');
	return page.url();
}

async function addPaidVisit(page: Page) {
	await page.goto('/services/new');
	await page.getByLabel('Service name').fill('Dry cut');
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill('40');
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');

	await page.goto('/staff/new');
	await page.getByLabel('Name').fill('Sam Rivera');
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
	await page.getByRole('button', { name: 'Add to Downtown' }).click();
	await expect(page.getByRole('button', { name: 'Remove from Downtown' })).toBeVisible();
	await page.getByLabel('Dry cut').check();
	await page.getByRole('button', { name: 'Save services' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.goto('/calendar/new?date=2026-02-02&time=10:00');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Search clients').fill('Jane');
	await page.getByRole('button', { name: 'Choose Jane Doe' }).click();
	await page.getByLabel(/Dry cut/).check();
	await page.getByLabel('Stylist').selectOption({ label: 'Sam Rivera' });
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(page).toHaveURL(/\/calendar\?date=/);

	await page.getByRole('link', { name: /Jane Doe/ }).click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'Complete and record payment' }).click();
	await expect(page.getByRole('button', { name: 'Remove payment' })).toBeVisible();
	return page.url();
}

/** Joins the owner's company as an admin, in a separate browser session. */
async function createAdmin(page: Page, browser: Browser) {
	const email = uniqueEmail('admin');
	await page.goto('/settings/team');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send invitation' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Invitation sent' })).toBeVisible();

	const context = await browser.newContext({ baseURL: 'http://localhost:4173' });
	const admin = await context.newPage();
	await admin.goto(await emailedLink(email));
	await admin.getByLabel('Your name').fill('New Admin');
	await admin.getByLabel('Password').fill(PASSWORD);
	await admin.getByRole('button', { name: 'Create account and join' }).click();
	await confirmEmail(admin, email);
	await expect(admin).toHaveURL('/dashboard');
	return admin;
}

test('search finds clients whatever the accents', async ({ page }) => {
	await createOwner(page, 'Accent Salon');
	await page.goto('/clients/new');
	await page.getByLabel('First name').fill('José');
	await page.getByLabel('Last name').fill('Núñez');
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);

	await page.goto('/clients?q=jose+nunez');
	await expect(page.getByRole('row', { name: /José Núñez/ })).toBeVisible();
});

test('an owner can export a client’s data as a file', async ({ page }) => {
	await createOwner(page, 'Export Salon');
	await addClient(page);

	const downloading = page.waitForEvent('download');
	await page.getByRole('link', { name: 'Export client data' }).click();
	const download = await downloading;

	expect(download.suggestedFilename()).toMatch(/^client-[0-9a-f-]{36}\.json$/);
	const path = await download.path();
	const { readFile } = await import('node:fs/promises');
	const data = JSON.parse(await readFile(path, 'utf8'));
	expect(data.client).toMatchObject({
		firstName: 'Jane',
		email: 'jane@example.com',
		allergies: 'Peroxide'
	});

	await page.goto('/settings/activity');
	await expect(page.getByRole('row', { name: /exported a client's data/ })).toBeVisible();
});

test('deleting erases the client, keeps revenue, and needs the name typed', async ({ page }) => {
	await createOwner(page, 'Delete Salon');
	const clientUrl = await addClient(page);
	const appointmentUrl = await addPaidVisit(page);

	await page.goto(clientUrl);
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Type Jane Doe to confirm').fill('Wrong Name');
	await page.getByRole('button', { name: 'Permanently delete client' }).click();
	await expect(page.getByText("The name doesn't match. Nothing was deleted.")).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Jane Doe' })).toBeVisible();

	await page.getByLabel('Type Jane Doe to confirm').fill('Jane Doe');
	await page.getByRole('button', { name: 'Permanently delete client' }).click();
	await expect(page).toHaveURL('/clients');
	await expect(page.getByRole('row', { name: /Jane Doe/ })).toHaveCount(0);

	expect((await page.goto(clientUrl))?.status()).toBe(404);

	// The appointment and its payment remain, with no personal details and no broken link.
	await page.goto(appointmentUrl);
	const summary = page.getByRole('region', { name: 'When' });
	await expect(summary).toContainText('Deleted client');
	await expect(summary.getByRole('link')).toHaveCount(0);
	await expect(page.getByText('Peroxide')).toHaveCount(0);

	await page.goto('/reports?from=2026-02-01&to=2026-02-28');
	await expect(page.locator('dl > div').first()).toContainText('$40.00');

	await page.goto('/settings/activity');
	await expect(page.getByRole('row', { name: /permanently deleted a client/ })).toBeVisible();
});

test('a client with upcoming appointments can’t be deleted', async ({ page }) => {
	await createOwner(page, 'Upcoming Salon');
	const clientUrl = await addClient(page);
	await addPaidVisit(page);

	await page.goto('/calendar/new?date=2030-01-07&time=10:00');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Search clients').fill('Jane');
	await page.getByRole('button', { name: 'Choose Jane Doe' }).click();
	await page.getByLabel(/Dry cut/).check();
	await page.getByLabel('Stylist').selectOption({ label: 'Sam Rivera' });
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(page).toHaveURL(/\/calendar\?date=/);

	await page.goto(clientUrl);
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Type Jane Doe to confirm').fill('Jane Doe');
	await page.getByRole('button', { name: 'Permanently delete client' }).click();
	await expect(page.getByText('upcoming appointments')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Jane Doe' })).toBeVisible();
});

test('payment changes show who made them, on the appointment and the activity page', async ({
	page
}) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Audit Salon');
	await addClient(page);
	const appointmentUrl = await addPaidVisit(page);

	await page.goto(appointmentUrl);
	await page.getByRole('button', { name: 'Remove payment' }).click();
	await expect(page.getByText('No payment recorded')).toBeVisible();

	const history = page.getByRole('region', { name: 'Payment history' });
	await expect(history).toContainText('Test Owner recorded a payment of $40.00');
	await expect(history).toContainText('Test Owner removed a payment of $40.00');

	await page.goto('/settings/activity');
	await expect(page.getByRole('row', { name: /removed a payment of \$40\.00/ })).toBeVisible();
	await page.getByRole('link', { name: 'View appointment' }).first().click();
	await expect(page).toHaveURL(appointmentUrl);
});

test('only owners can export, delete, or see activity', async ({ page, browser }) => {
	await createOwner(page, 'Owner Only Salon');
	const clientUrl = await addClient(page);
	const admin = await createAdmin(page, browser);

	await admin.goto(clientUrl);
	await expect(admin.getByRole('heading', { name: 'Jane Doe' })).toBeVisible();
	await expect(admin.getByRole('region', { name: 'Privacy' })).toHaveCount(0);
	await expect(admin.getByRole('link', { name: 'Activity' })).toHaveCount(0);

	expect((await admin.request.get(`${clientUrl}/export`)).status()).toBe(403);
	expect((await admin.goto('/settings/activity'))?.status()).toBe(403);

	const deleted = await admin.request.post(`${clientUrl}?/deleteClient`, {
		form: { confirmName: 'Jane Doe' },
		headers: { origin: 'http://localhost:4173', accept: 'application/json' }
	});
	expect(deleted.status()).toBe(403);

	await admin.goto(clientUrl);
	await expect(admin.getByRole('heading', { name: 'Jane Doe' })).toBeVisible();
});

test('another company can’t export or delete a client', async ({ page }) => {
	await createOwner(page, 'Export Owner');
	const clientUrl = await addClient(page);

	await signOut(page);
	await createOwner(page, 'Export Rival');

	expect((await page.request.get(`${clientUrl}/export`)).status()).toBe(404);
	const deleted = await page.request.post(`${clientUrl}?/deleteClient`, {
		form: { confirmName: 'Jane Doe' },
		headers: { origin: new URL(page.url()).origin, accept: 'application/json' }
	});
	expect(deleted.status()).toBe(404);
});

test('missing pages get a helpful message and a way back', async ({ page }) => {
	await createOwner(page, 'Error Page Salon');

	const response = await page.goto('/does-not-exist');

	expect(response?.status()).toBe(404);
	await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
	await page.getByRole('link', { name: 'Go to your dashboard' }).click();
	await expect(page).toHaveURL('/dashboard');
});
