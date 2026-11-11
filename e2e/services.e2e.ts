import { expect, test, type Page } from '@playwright/test';
import { acceptConfirmations, createOwner, signOut } from './helpers';

async function addService(
	page: Page,
	name: string,
	category: string,
	price: string,
	minutes = '45'
) {
	await page.goto('/services/new');
	await page.getByLabel('Service name').fill(name);
	await page.getByLabel('Category').fill(category);
	await page.getByLabel(/^Price/).fill(price);
	await page.getByLabel('Duration (minutes)').fill(minutes);
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');
}

test('services are added, grouped by category and edited', async ({ page }) => {
	await createOwner(page, 'Menu Salon');
	await page.getByRole('link', { name: 'Services', exact: true }).click();
	await expect(page.getByText('No services yet.')).toBeVisible();

	await addService(page, 'Balayage', 'Colour', '120');
	await addService(page, 'Dry cut', 'Cuts', '45.50', '30');

	await expect(page.getByRole('heading', { name: 'Colour' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Cuts' })).toBeVisible();
	const row = page.getByRole('row', { name: /Dry cut/ });
	await expect(row).toContainText('$45.50');
	await expect(row).toContainText('30 min');
	await expect(row).toContainText('Active');

	await page.getByRole('link', { name: 'Edit Dry cut' }).click();
	await expect(page.getByLabel(/^Price/)).toHaveValue('45.50');
	await page.getByLabel(/^Price/).fill('50');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.goto('/services');
	await expect(page.getByRole('row', { name: /Dry cut/ })).toContainText('$50.00');

	// A buffer after the service is saved and shown again when editing.
	await page.getByRole('link', { name: 'Edit Balayage' }).click();
	await expect(page.getByLabel('Buffer after (minutes)')).toHaveValue('0');
	await page.getByLabel('Buffer after (minutes)').fill('15');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();
	await page.reload();
	await expect(page.getByLabel('Buffer after (minutes)')).toHaveValue('15');
});

test('invalid prices and durations are rejected by the server', async ({ page }) => {
	await createOwner(page, 'Validation Menu');
	await page.goto('/services/new');
	await page.getByLabel('Service name').fill('Trim');
	await page.getByLabel('Category').fill('Cuts');

	await page.getByLabel(/^Price/).fill('1,000');
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page.getByText('Enter a valid price')).toBeVisible();
	await expect(page.getByLabel('Service name')).toHaveValue('Trim');

	const headers = { origin: new URL(page.url()).origin, accept: 'application/json' };
	const response = await page.request.post('/services/new', {
		form: { name: 'Trim', category: 'Cuts', price: '10', durationMinutes: '7' },
		headers
	});
	expect(JSON.parse(await response.text()).type).toBe('failure');

	const buffer = await page.request.post('/services/new', {
		form: {
			name: 'Trim',
			category: 'Cuts',
			price: '10',
			durationMinutes: '30',
			bufferMinutes: '125'
		},
		headers
	});
	expect(JSON.parse(await buffer.text()).type).toBe('failure');
});

test('a service can be deactivated and reactivated', async ({ page }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Active Menu');
	await addService(page, 'Perm', 'Treatments', '80');

	await page.getByRole('link', { name: 'Edit Perm' }).click();
	await page.getByRole('button', { name: 'Deactivate service' }).click();
	await expect(page).toHaveURL('/services');
	await expect(page.getByRole('row', { name: /Perm/ })).toContainText('Inactive');

	await page.getByRole('link', { name: 'Edit Perm' }).click();
	await page.getByRole('button', { name: 'Reactivate service' }).click();
	await expect(page).toHaveURL('/services');
	await expect(page.getByRole('row', { name: /Perm/ })).not.toContainText('Inactive');
});

test('currency locks once a service has a price', async ({ page }) => {
	await createOwner(page, 'Currency Salon');

	await page.goto('/settings/company');
	await page.getByLabel('Currency').selectOption('JPY');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	// A currency without decimals stores whole units.
	await addService(page, 'Cut', 'Cuts', '5000');
	await expect(page.getByRole('row', { name: /Cut/ })).toContainText('¥5,000');

	await page.goto('/settings/company');
	await expect(page.getByLabel('Currency')).toBeDisabled();
	await page.getByLabel('Company name').fill('Renamed Salon');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	// The server enforces the lock too.
	const response = await page.request.post('/settings/company', {
		form: { name: 'Renamed Salon', currency: 'USD', locale: 'en-US', weekStart: '1' },
		headers: { origin: new URL(page.url()).origin, accept: 'application/json' }
	});
	expect(JSON.parse(await response.text()).type).toBe('failure');
	await page.goto('/services');
	await expect(page.getByRole('row', { name: /Cut/ })).toContainText('¥5,000');
});

test('one company cannot open another company’s service', async ({ page }) => {
	await createOwner(page, 'Service Owner');
	await addService(page, 'Secret', 'Cuts', '10');
	await page.getByRole('link', { name: 'Edit Secret' }).click();
	await expect(page).toHaveURL(/\/services\/[0-9a-f-]{36}$/);
	const url = page.url();

	await signOut(page);
	await createOwner(page, 'Other Company');

	expect((await page.goto(url))?.status()).toBe(404);
});
