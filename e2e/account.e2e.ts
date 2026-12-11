import { expect, test } from '@playwright/test';
import { createOwner, PASSWORD, signIn, signOut } from './helpers';

test('the name can be changed, and shows in the sidebar', async ({ page }) => {
	await createOwner(page, 'Account Salon');
	await page.getByRole('link', { name: /Account settings/ }).click();
	await expect(page).toHaveURL('/account');
	await page.waitForLoadState('networkidle');

	await page.getByLabel('Your name').fill('Renamed Owner');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();
	await expect(page.getByRole('complementary')).toContainText('Renamed Owner');

	await page.getByLabel('Your name').fill('   ');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('This field is required.')).toBeVisible();
});

test('the password changes only with the current one, and signs out other devices', async ({
	page,
	browser
}) => {
	const email = await createOwner(page, 'Password Salon');

	const other = await (await browser.newContext({ baseURL: 'http://localhost:4173' })).newPage();
	await signIn(other, email);
	await expect(other).toHaveURL('/dashboard');

	await page.goto('/account');
	await page.waitForLoadState('networkidle');
	await expect(page.getByRole('listitem').filter({ hasText: 'This device' })).toHaveCount(1);
	await expect(page.getByRole('listitem').filter({ hasText: 'Last active' })).toHaveCount(2);

	const passwordSection = page.getByRole('region', { name: 'Password', exact: true });
	await passwordSection.getByLabel('Current password').fill('not-my-password');
	await passwordSection.getByLabel('New password').fill('a-brand-new-password');
	await passwordSection.getByRole('button', { name: 'Change password' }).click();
	await expect(
		page.getByRole('alert').filter({ hasText: 'current password is incorrect' })
	).toBeVisible();

	await passwordSection.getByLabel('Current password').fill(PASSWORD);
	await passwordSection.getByRole('button', { name: 'Change password' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Password changed.' })).toBeVisible();

	// The other browser was signed out, and this one stays signed in.
	await other.goto('/dashboard');
	await expect(other).toHaveURL('/login');
	await page.goto('/dashboard');
	await expect(page).toHaveURL('/dashboard');

	await signOut(page);
	await signIn(page, email, 'a-brand-new-password');
	await expect(page).toHaveURL('/dashboard');
});

test('other devices can be signed out without changing the password', async ({ page, browser }) => {
	const email = await createOwner(page, 'Sessions Salon');
	const other = await (await browser.newContext({ baseURL: 'http://localhost:4173' })).newPage();
	await signIn(other, email);
	await expect(other).toHaveURL('/dashboard');

	await page.goto('/account');
	await page.getByRole('button', { name: 'Sign out other devices' }).click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Signed out of every other device.' })
	).toBeVisible();
	await expect(page.getByRole('button', { name: 'Sign out other devices' })).toHaveCount(0);

	await other.goto('/dashboard');
	await expect(other).toHaveURL('/login');
});
