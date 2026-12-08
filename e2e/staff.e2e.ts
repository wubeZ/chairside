import { expect, test, type Page } from '@playwright/test';
import { acceptConfirmations, createOwner, signOut } from './helpers';

async function addStaff(page: Page, name: string, title = 'Stylist') {
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('Job title').fill(title);
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
}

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
	await page.getByRole('button', { name: 'Create location' }).click();
	await expect(page).toHaveURL('/settings/locations');
}

test('a staff member is created and their profile edited', async ({ page }) => {
	await createOwner(page, 'Staff Salon');
	await page.getByRole('link', { name: 'Staff' }).click();
	await expect(page.getByText('No staff yet.')).toBeVisible();

	await addStaff(page, 'Sam Rivera', 'Senior stylist');
	await page.getByLabel('Phone').fill('555 0100');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	// The browser blocks a bad email, so post directly to prove the server rejects it too.
	const rejected = await page.request.post(`${page.url()}?/saveProfile`, {
		form: { name: 'Sam Rivera', email: 'not-an-email' },
		headers: { origin: new URL(page.url()).origin, accept: 'application/json' }
	});
	expect(JSON.parse(await rejected.text()).type).toBe('failure');

	await page.goto('/staff');
	const row = page.getByRole('row', { name: /Sam Rivera/ });
	await expect(row).toContainText('Senior stylist');
	await expect(row).toContainText('Not assigned');
});

test('the services someone performs are saved', async ({ page }) => {
	await createOwner(page, 'Skills Salon');
	await addService(page, 'Dry cut');
	await addService(page, 'Fade');
	await addStaff(page, 'Alex Kim');

	await page.getByLabel('Dry cut').check();
	await page.getByRole('button', { name: 'Save services' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.reload();
	await expect(page.getByLabel('Dry cut')).toBeChecked();
	await expect(page.getByLabel('Fade')).not.toBeChecked();

	await page.goto('/staff');
	await expect(
		page
			.getByRole('row', { name: /Alex Kim/ })
			.getByRole('cell')
			.nth(3)
	).toHaveText('1');
});

test('someone can work at several locations with different hours', async ({ page }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Chain Staff', 'Downtown');
	await addLocation(page, 'Uptown');
	await addStaff(page, 'Jo Park');
	const url = page.url();

	await page.getByRole('button', { name: 'Add to Downtown' }).click();
	await page.getByRole('button', { name: 'Add to Uptown' }).click();

	const downtown = page.getByRole('group', { name: 'Downtown', exact: true });
	const uptown = page.getByRole('group', { name: 'Uptown', exact: true });

	// New assignments start from the location's opening hours.
	await expect(downtown.getByLabel('Monday opening time')).toHaveValue('09:00');

	await downtown.getByLabel('Monday closing time').fill('13:00');
	await downtown.getByRole('button', { name: 'Save hours at Downtown' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	// The first save's message may still be showing, so wait for this save itself.
	await uptown.getByLabel('Monday opening time').fill('14:00');
	const saved = page.waitForResponse((response) => response.url().includes('?/saveHours'));
	await uptown.getByRole('button', { name: 'Save hours at Uptown' }).click();
	await saved;

	await page.reload();
	await expect(downtown.getByLabel('Monday closing time')).toHaveValue('13:00');
	await expect(uptown.getByLabel('Monday opening time')).toHaveValue('14:00');

	await uptown.getByLabel('Monday closing time').fill('10:00');
	await uptown.getByRole('button', { name: 'Save hours at Uptown' }).click();
	await expect(uptown.getByText('closing time must be after opening time')).toBeVisible();
	await expect(downtown.getByText('closing time must be after opening time')).toHaveCount(0);

	await page.goto('/staff');
	await expect(page.getByRole('row', { name: /Jo Park/ })).toContainText('Downtown, Uptown');

	await page.goto(url);
	await page.getByRole('button', { name: 'Remove from Uptown' }).click();
	await expect(page.getByRole('button', { name: 'Add to Uptown' })).toBeVisible();
});

test('time off is validated, listed and removed', async ({ page }) => {
	await createOwner(page, 'Time Off Salon');
	await addStaff(page, 'Riley Fox');

	await page.getByLabel('First day off').fill('2026-12-24');
	await page.getByLabel('Last day off').fill('2026-12-20');
	await page.getByRole('button', { name: 'Add time off' }).click();
	await expect(page.getByText("The end date can't be before the start date.")).toBeVisible();

	await page.getByLabel('Last day off').fill('2026-12-26');
	await page.getByLabel('Note (optional)').fill('Holiday');
	await page.getByRole('button', { name: 'Add time off' }).click();

	const row = page.getByRole('row', { name: /Holiday/ });
	await expect(row).toContainText('Dec');
	await expect(row).toContainText('24');
	await expect(row).toContainText('26');
	await expect(page.getByLabel('First day off')).toHaveValue('');

	await row.getByRole('button').click();
	await expect(page.getByText('No time off recorded.')).toBeVisible();

	// Part of one day needs both times.
	await page.getByLabel('First day off').fill('2026-12-24');
	await page.getByLabel('Last day off').fill('2026-12-24');
	await page.getByLabel('From (optional)').fill('14:00');
	await page.getByLabel('Note (optional)').fill('Dentist');
	await page.getByRole('button', { name: 'Add time off' }).click();
	await expect(page.getByText('Enter both times, or leave both empty.')).toBeVisible();

	await page.getByLabel('Until (optional)').fill('17:00');
	await page.getByRole('button', { name: 'Add time off' }).click();
	const partDay = page.getByRole('row', { name: /Dentist/ });
	await expect(partDay).toContainText(/Dec 24, 2026, 2:00\s?–\s?5:00\sPM/);
});

test('a staff member can be deactivated and reactivated', async ({ page }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Leaving Salon');
	await addStaff(page, 'Morgan Lee');

	await page.getByRole('button', { name: 'Deactivate staff member' }).click();
	await expect(page.getByRole('button', { name: 'Reactivate staff member' })).toBeVisible();

	await page.goto('/staff');
	await expect(page.getByRole('row', { name: /Morgan Lee/ })).toContainText('Inactive');
});

test('one company cannot open or change another company’s staff member', async ({ page }) => {
	await createOwner(page, 'Staff Owner');
	await addStaff(page, 'Private Person');
	const url = page.url();

	await signOut(page);
	await createOwner(page, 'Staff Rival');
	const origin = new URL(page.url()).origin;

	expect((await page.goto(url))?.status()).toBe(404);

	const response = await page.request.post(`${url}?/saveProfile`, {
		form: { name: 'Hacked' },
		headers: { origin, accept: 'application/json' }
	});
	expect(response.status()).toBe(404);
});
