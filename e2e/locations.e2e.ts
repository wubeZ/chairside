import { expect, test, type Page } from '@playwright/test';
import { acceptConfirmations, createOwner, signOut } from './helpers';

async function addLocation(page: Page, name: string, timeZone = 'Europe/Paris') {
	await page.goto('/settings/locations/new');
	await page.getByLabel('Location name').fill(name);
	await page.getByLabel('Time zone').selectOption(timeZone);
	await page.getByRole('button', { name: 'Create location' }).click();
	await expect(page).toHaveURL('/settings/locations');
}

test('a single-location company does not see the switcher', async ({ page }) => {
	await createOwner(page, 'One Location');

	await expect(page.getByLabel('Location', { exact: true })).toHaveCount(0);
});

test('a chain can add locations and switch between them', async ({ page }) => {
	await createOwner(page, 'Chain Salon', 'Downtown');
	await addLocation(page, 'Uptown');

	const row = page.getByRole('row', { name: /Uptown/ });
	await expect(row).toContainText('Europe/Paris');
	await expect(row).toContainText('Active');

	await page.goto('/dashboard');
	const switcher = page.getByLabel('Location', { exact: true });
	await expect(page.getByText('You are viewing all locations.')).toBeVisible();

	await switcher.selectOption({ label: 'Uptown' });
	await expect(page.getByText('You are viewing Uptown.')).toBeVisible();

	await page.reload();
	await expect(page.getByText('You are viewing Uptown.')).toBeVisible();

	await switcher.selectOption({ label: 'All locations' });
	await expect(page.getByText('You are viewing all locations.')).toBeVisible();
});

test('opening hours are validated and saved', async ({ page }) => {
	await createOwner(page, 'Hours Salon');
	await page.goto('/settings/locations');
	await page.getByRole('link', { name: 'Edit Downtown' }).click();

	await page.getByLabel('Monday opening time').fill('18:00');
	await page.getByLabel('Monday closing time').fill('09:00');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('closing time must be after opening time')).toBeVisible();

	await page.getByLabel('Monday opening time').fill('08:15');
	await page.getByLabel('Monday closing time').fill('20:45');
	await page.getByLabel('Open on Sunday').check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.reload();
	await expect(page.getByLabel('Monday opening time')).toHaveValue('08:15');
	await expect(page.getByLabel('Monday closing time')).toHaveValue('20:45');
	await expect(page.getByLabel('Open on Sunday')).toBeChecked();
});

test('the only active location cannot be deactivated, others can', async ({ page }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Deactivate Salon', 'Downtown');

	await page.goto('/settings/locations');
	await page.getByRole('link', { name: 'Edit Downtown' }).click();
	await page.getByRole('button', { name: 'Deactivate location' }).click();
	await expect(page.getByText("You can't deactivate your only active location.")).toBeVisible();

	await addLocation(page, 'Uptown');
	await page.getByRole('link', { name: 'Edit Downtown' }).click();
	await page.getByRole('button', { name: 'Deactivate location' }).click();
	await expect(page).toHaveURL('/settings/locations');
	await expect(page.getByRole('row', { name: /Downtown/ })).toContainText('Inactive');

	// One active location remains, so the switcher goes away.
	await page.goto('/dashboard');
	await expect(page.getByLabel('Location', { exact: true })).toHaveCount(0);
	await expect(page.getByText('You are viewing Uptown.')).toBeVisible();
});

test('one company cannot open or switch to another company’s location', async ({ page }) => {
	await createOwner(page, 'Company A', 'A Main');
	await page.goto('/settings/locations');
	await page.getByRole('link', { name: 'Edit A Main' }).click();
	await expect(page).toHaveURL(/\/settings\/locations\/[0-9a-f-]{36}$/);
	const locationUrl = page.url();
	const locationId = locationUrl.split('/').at(-1)!;

	await signOut(page);
	await createOwner(page, 'Company B', 'B Main');

	const opened = await page.goto(locationUrl);
	expect(opened?.status()).toBe(404);

	const switched = await page.request.post('/switch-location', {
		form: { locationId },
		headers: { origin: new URL(page.url()).origin },
		maxRedirects: 0
	});
	expect(switched.status()).toBe(400);
});

test('switching location cannot redirect to another website', async ({ page }) => {
	await createOwner(page, 'Redirect Salon');

	for (const returnTo of ['https://evil.example', '//evil.example', '/\\evil.example']) {
		const response = await page.request.post('/switch-location', {
			form: { locationId: 'all', returnTo },
			headers: { origin: new URL(page.url()).origin },
			maxRedirects: 0
		});
		expect(response.headers().location).toBe('/dashboard');
	}
});
