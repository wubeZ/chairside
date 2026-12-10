import { expect, test } from '@playwright/test';
import {
	createOwner,
	emailedLink,
	PASSWORD,
	signIn,
	signOut,
	signUp,
	uniqueEmail
} from './helpers';

test('the home page is public, and leads to sign-up and sign-in', async ({ page }) => {
	await page.goto('/');
	await expect(
		page.getByRole('heading', {
			level: 1,
			name: 'The appointment book for salons with more than one chair.'
		})
	).toBeVisible();
	await expect(page.getByRole('img', { name: /A sample morning/ })).toBeVisible();
	await expect(page.getByText('Free while in early access. No card needed.')).toBeVisible();

	await page.getByRole('link', { name: 'Create your salon' }).first().click();
	await expect(page).toHaveURL('/signup');
	await page.goto('/');
	await page
		.getByRole('navigation', { name: 'Account' })
		.getByRole('link', { name: 'Sign in' })
		.click();
	await expect(page).toHaveURL('/login');
});

test('signed-in owners go from the home page straight to their dashboard', async ({ page }) => {
	await createOwner(page, 'Home Salon');
	await page.goto('/');
	await expect(page).toHaveURL('/dashboard');
});

test('signed-out visitors are sent to sign in', async ({ page }) => {
	for (const path of ['/dashboard', '/settings/company', '/settings/team', '/setup']) {
		await page.goto(path);
		await expect(page).toHaveURL('/login');
	}
});

test('an unknown page shows a 404 rather than a redirect', async ({ page }) => {
	const response = await page.goto('/does-not-exist');

	expect(response?.status()).toBe(404);
});

test('a new owner signs up, creates a company, signs out and back in', async ({ page }) => {
	const email = await createOwner(page, 'Glow Studio');

	await expect(page.getByText('Glow Studio')).toBeVisible();
	await expect(page.getByText(/ at Downtown\. /)).toBeVisible();

	await signOut(page);
	await signIn(page, email);
	await expect(page).toHaveURL('/dashboard');
});

test('an account without a company is sent to setup, and can finish later', async ({ page }) => {
	const email = uniqueEmail('later');
	await signUp(page, email);

	await page.goto('/dashboard');
	await expect(page).toHaveURL('/setup');

	await page.context().clearCookies();
	await signIn(page, email);
	await expect(page).toHaveURL('/setup');
});

test('signed-in users cannot return to setup or the sign-in pages', async ({ page }) => {
	await createOwner(page, 'Setup Once');

	await page.goto('/setup');
	await expect(page).toHaveURL('/dashboard');
	await page.goto('/login');
	await expect(page).toHaveURL('/dashboard');
});

test('wrong passwords and duplicate emails show clear errors', async ({ page }) => {
	const email = await createOwner(page, 'Error Salon');
	await signOut(page);

	await signIn(page, email, 'not-the-right-password');
	await expect(
		page.getByRole('alert').filter({ hasText: 'Incorrect email or password.' })
	).toBeVisible();

	// Signing up with a taken email looks the same as a new account, so nobody can use the form to
	// find out who has one. The owner of the address gets an email saying so instead.
	await page.goto('/signup');
	await page.getByLabel('Your name').fill('Someone');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
	expect(await emailedLink(email, 'You already have a Chairside account')).toMatch(/\/login$/);
});

test('a new account confirms its email address before signing in', async ({ page }) => {
	const email = uniqueEmail('confirm');
	await page.goto('/signup');
	await page.getByLabel('Your name').fill('New Owner');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByRole('status').filter({ hasText: email })).toBeVisible();
	const first = await emailedLink(email, 'Confirm your email');

	// Signing in first is refused, and sends a fresh link.
	await signIn(page, email);
	await expect(
		page.getByRole('alert').filter({ hasText: 'Confirm your email address first.' })
	).toBeVisible();
	await expect.poll(() => emailedLink(email, 'Confirm your email')).not.toBe(first);

	// The link signs them in and carries on to setting up the salon.
	await page.goto(await emailedLink(email, 'Confirm your email'));
	await expect(page).toHaveURL('/setup');

	// A link can't be used to sign in a second time after signing out.
	await page.context().clearCookies();
	await page.goto(first);
	await expect(page).toHaveURL(/\/login/);
});

test('a forgotten password can be reset through the emailed link', async ({ page }) => {
	const email = await createOwner(page, 'Reset Salon');
	await signOut(page);

	await page.goto('/forgot-password');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send reset link' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'reset link' })).toBeVisible();

	await page.goto(await emailedLink(email));
	await expect(page).toHaveURL(/\/reset-password\?token=/);
	const newPassword = 'a-brand-new-password';
	await page.getByLabel('New password').fill(newPassword);
	await page.getByRole('button', { name: 'Save new password' }).click();
	await expect(page).toHaveURL('/login?reset=1');
	await expect(page.getByText('Your password has been changed.')).toBeVisible();

	await signIn(page, email, PASSWORD);
	await expect(page.getByRole('alert').filter({ hasText: 'Incorrect' })).toBeVisible();
	await signIn(page, email, newPassword);
	await expect(page).toHaveURL('/dashboard');
});

test('password reset does not reveal whether an account exists', async ({ page }) => {
	await page.goto('/forgot-password');
	await page.getByLabel('Email').fill(uniqueEmail('nobody'));
	await page.getByRole('button', { name: 'Send reset link' }).click();

	await expect(page.getByRole('status').filter({ hasText: 'If an account exists' })).toBeVisible();
});

test('company settings can be changed', async ({ page }) => {
	await createOwner(page, 'Old Name');

	await page.getByRole('link', { name: 'Company' }).click();
	await page.getByLabel('Company name').fill('New Name');
	await page.getByLabel('Currency').selectOption('EUR');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.reload();
	await expect(page.getByLabel('Company name')).toHaveValue('New Name');
	await expect(page.getByLabel('Currency')).toHaveValue('EUR');
	await expect(page.locator('aside').getByText('New Name')).toBeVisible();
});

test('blank company settings show a field error', async ({ page }) => {
	await createOwner(page, 'Validation Salon');

	await page.goto('/settings/company');
	await page.getByLabel('Company name').fill('   ');
	await page.getByRole('button', { name: 'Save changes' }).click();

	await expect(page.getByText('This field is required.')).toBeVisible();
	await expect(page.getByLabel('Company name')).toHaveAttribute('aria-invalid', 'true');
});

test('a new salon gets a setup checklist that ticks off as it goes', async ({ page }) => {
	await createOwner(page, 'Checklist Salon');
	const checklist = page.getByRole('region', { name: 'Get your salon ready' });
	await expect(checklist).toContainText('0 of 4 done');

	await checklist.getByRole('link', { name: /Add your services/ }).click();
	await expect(page).toHaveURL('/services/new');
	await page.getByLabel('Service name').fill('Dry cut');
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill('40');
	await page.getByLabel('Duration (minutes)').fill('30');
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');

	await page.goto('/dashboard');
	await expect(checklist).toContainText('1 of 4 done');
	await expect(checklist.getByRole('link', { name: /Add your services/ })).toContainText('Done');
	await expect(checklist.getByRole('link', { name: /Add your stylists/ })).toContainText(
		'Not done yet'
	);
});

test('the company setup page keeps its own heading', async ({ page }) => {
	await signUp(page, uniqueEmail('heading'));
	await expect(page.getByRole('heading', { level: 1, name: 'Set up your company' })).toBeVisible();
});
