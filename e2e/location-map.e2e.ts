import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createOwner } from './helpers';

// A 1x1 grey PNG, served in place of real map tiles.
const TILE = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8+/btfwAJmQPcTfJtRQAAAABJRU5ErkJggg==',
	'base64'
);

/** Answers map and address requests locally, so tests never use OpenStreetMap's servers. */
async function stubMapServices(page: Page, found = true) {
	await page.route('https://tile.openstreetmap.org/**', (route) =>
		route.fulfill({ body: TILE, contentType: 'image/png' })
	);
	await page.route('https://nominatim.openstreetmap.org/**', (route) =>
		route.fulfill({
			json: found ? [{ lat: '40.7128', lon: '-74.006' }] : []
		})
	);
}

async function openEditPage(page: Page) {
	await page.goto('/settings/locations');
	await page.getByRole('link', { name: 'Edit Downtown' }).click();
	await expect(page).toHaveURL(/\/settings\/locations\/[0-9a-f-]{36}$/);
	await page.waitForLoadState('networkidle');
}

test('the map loads only when asked, so nothing is sent to OpenStreetMap by default', async ({
	page
}) => {
	const mapRequests: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('openstreetmap.org')) mapRequests.push(request.url());
	});
	await stubMapServices(page);
	await createOwner(page, 'Map Salon');
	await openEditPage(page);

	await expect(page.getByRole('application', { name: /Map for placing/ })).toHaveCount(0);
	expect(mapRequests).toEqual([]);

	await page.getByRole('button', { name: 'Show map' }).click();
	await expect(page.getByRole('application', { name: /Map for placing/ })).toBeVisible();
	await expect(page.getByText('OpenStreetMap')).toBeVisible();
	await expect.poll(() => mapRequests.length).toBeGreaterThan(0);
});

test('an address is found, the pin is saved, and links to directions', async ({ page }) => {
	await stubMapServices(page);
	await createOwner(page, 'Pin Salon');
	await openEditPage(page);

	await expect(page.getByRole('button', { name: 'Find address on map' })).toBeDisabled();
	await page.getByLabel('Address').fill('1 Main Street, New York');
	await page.getByRole('button', { name: 'Find address on map' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Pin placed.' })).toBeVisible();

	const results = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
		.analyze();
	expect(results.violations.map((violation) => violation.id)).toEqual([]);

	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.reload();
	const directions = page.getByRole('link', { name: 'Open in Google Maps' });
	await expect(directions).toHaveAttribute('href', /query=40\.7128,-74\.006/);
	await expect(directions).toHaveAttribute('target', '_blank');

	await page.getByRole('button', { name: 'Remove pin' }).click();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('link', { name: 'Open in Google Maps' })).toHaveCount(0);
});

test('an address that can’t be found says so, and clicking the map places the pin', async ({
	page
}) => {
	await stubMapServices(page, false);
	await createOwner(page, 'Click Salon');
	await openEditPage(page);

	await page.getByLabel('Address').fill('Nowhere at all');
	await page.getByRole('button', { name: 'Find address on map' }).click();
	await expect(page.getByText("That address wasn't found.")).toBeVisible();

	const map = page.getByRole('application', { name: /Map for placing/ });
	await map.click({ position: { x: 150, y: 120 } });
	await expect(page.getByRole('status').filter({ hasText: 'Pin placed.' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Open in Google Maps' })).toBeVisible();
});

test('the server rejects an invalid pin', async ({ page }) => {
	await createOwner(page, 'Bad Pin Salon');
	await openEditPage(page);

	const response = await page.request.post(`${page.url()}?/save`, {
		form: { name: 'Downtown', timeZone: 'UTC', latitude: '95', longitude: '0' },
		headers: { origin: new URL(page.url()).origin, accept: 'application/json' }
	});
	expect(JSON.parse(await response.text()).type).toBe('failure');
});

test.describe('in dark mode', () => {
	test.use({ colorScheme: 'dark' });

	test('the map darkens with the theme and stays accessible', async ({ page }) => {
		await stubMapServices(page);
		await createOwner(page, 'Dark Map Salon');
		await openEditPage(page);

		await page.getByLabel('Address').fill('1 Main Street, New York');
		await page.getByRole('button', { name: 'Find address on map' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Pin placed.' })).toBeVisible();

		const tiles = page.locator('.map-tiles');
		await expect(tiles).toHaveCSS('filter', /invert\(1\)/);
		await expect(page.locator('.location-map .leaflet-bar a').first()).not.toHaveCSS(
			'background-color',
			'rgb(255, 255, 255)'
		);

		const results = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
			.analyze();
		expect(results.violations.map((violation) => violation.id)).toEqual([]);

		// Choosing light mode in the app wins over the device's dark setting.
		await page.getByRole('radio', { name: 'Light' }).check({ force: true });
		await expect(tiles).toHaveCSS('filter', 'none');
	});
});
