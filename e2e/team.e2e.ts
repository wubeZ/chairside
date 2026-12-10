import { expect, test, type Browser, type Page } from '@playwright/test';
import {
	acceptConfirmations,
	confirmEmail,
	createOwner,
	emailedLink,
	PASSWORD,
	signOut,
	signUp,
	uniqueEmail
} from './helpers';

async function invite(page: Page, email: string) {
	await page.goto('/settings/team');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send invitation' }).click();
	await expect(page.getByRole('status').filter({ hasText: `Invitation sent` })).toBeVisible();
}

async function newSession(browser: Browser, url: string) {
	const page = await (await browser.newContext({ baseURL: 'http://localhost:4173' })).newPage();
	await page.goto(url);
	return page;
}

async function acceptAsNewUser(browser: Browser, email: string, link: string, name = 'New Admin') {
	const page = await newSession(browser, link);
	await page.getByLabel('Your name').fill(name);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Create account and join' }).click();
	await confirmEmail(page, email);
	await expect(page).toHaveURL('/dashboard');
	return page;
}

test('an invited admin joins, gets access, and is removed by the owner', async ({
	page,
	browser
}) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Team Salon');

	const email = uniqueEmail('admin');
	await invite(page, email);
	await expect(page.getByRole('row', { name: new RegExp(email) })).toBeVisible();

	const admin = await acceptAsNewUser(browser, email, await emailedLink(email));
	await expect(admin.getByText('Team Salon')).toBeVisible();

	// Admins can manage settings, but not the team.
	await admin.goto('/settings/company');
	await expect(admin.getByLabel('Company name')).toHaveValue('Team Salon');
	await admin.goto('/settings/team');
	await expect(admin.getByRole('row', { name: /Test Owner/ })).toBeVisible();
	await expect(admin.getByRole('button', { name: 'Send invitation' })).toHaveCount(0);
	await expect(admin.getByRole('button', { name: /Remove/ })).toHaveCount(0);

	// The server enforces this too, not just the page.
	const sneakyEmail = uniqueEmail('sneaky');
	const blocked = await admin.request.post('/settings/team?/invite', {
		form: { email: sneakyEmail },
		headers: { origin: 'http://localhost:4173', accept: 'application/json' }
	});
	expect(blocked.status()).toBe(403);

	await page.reload();
	await expect(page.getByRole('row', { name: /New Admin/ })).toBeVisible();
	await expect(page.getByText(sneakyEmail)).toHaveCount(0);
	await page.getByRole('button', { name: 'Remove New Admin' }).click();
	await expect(page.getByRole('row', { name: /New Admin/ })).toHaveCount(0);

	// Their session ended straight away.
	await admin.goto('/dashboard');
	await expect(admin).toHaveURL('/login');
});

test('invitation links cannot be reused or used by the wrong account', async ({
	page,
	browser
}) => {
	await createOwner(page, 'Link Salon');

	const email = uniqueEmail('admin');
	await invite(page, email);
	const link = await emailedLink(email);

	const stranger = await browser.newContext({ baseURL: 'http://localhost:4173' });
	const strangerPage = await stranger.newPage();
	await signUp(strangerPage, uniqueEmail('stranger'), 'Stranger');
	await strangerPage.goto(link);
	await expect(strangerPage.getByText(/this invitation is for/)).toBeVisible();
	await expect(strangerPage.getByRole('button', { name: 'Accept invitation' })).toHaveCount(0);

	await acceptAsNewUser(browser, email, link);

	const reused = await newSession(browser, link);
	await expect(reused.getByRole('heading', { name: 'Invitation unavailable' })).toBeVisible();
});

test('an existing account without a company signs in, then accepts', async ({ page, browser }) => {
	await createOwner(page, 'Existing Account Salon');

	const email = uniqueEmail('existing');
	const existing = await browser.newContext({ baseURL: 'http://localhost:4173' });
	const existingPage = await existing.newPage();
	await signUp(existingPage, email, 'Existing Person');
	await existing.clearCookies();

	await invite(page, email);
	await existingPage.goto(await emailedLink(email));
	await existingPage.getByRole('link', { name: 'Sign in' }).click();
	await existingPage.getByLabel('Email').fill(email);
	await existingPage.getByLabel('Password').fill(PASSWORD);
	await existingPage.getByRole('button', { name: 'Sign in' }).click();

	await existingPage.getByRole('button', { name: 'Accept invitation' }).click();
	await expect(existingPage).toHaveURL('/dashboard');
	await expect(existingPage.getByText('Existing Account Salon')).toBeVisible();
});

test('a revoked invitation stops working', async ({ page, browser }) => {
	await createOwner(page, 'Revoke Salon');

	const email = uniqueEmail('revoked');
	await invite(page, email);
	const link = await emailedLink(email);

	await page.getByRole('button', { name: `Revoke invitation for ${email}` }).click();
	await expect(page.getByText('No pending invitations.')).toBeVisible();

	const revoked = await newSession(browser, link);
	await expect(revoked.getByRole('heading', { name: 'Invitation unavailable' })).toBeVisible();
});

test('owners cannot invite someone already on the team', async ({ page }) => {
	const email = await createOwner(page, 'Duplicate Salon');

	await page.goto('/settings/team');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send invitation' }).click();

	await expect(page.getByText('This person is already on your team.')).toBeVisible();
	await signOut(page);
});

test('the invitation link is shown to share by hand, and works', async ({ page, browser }) => {
	await createOwner(page, 'Share Salon');
	const email = uniqueEmail('shared');

	await page.goto('/settings/team');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send invitation' }).click();

	const share = page.getByRole('region', { name: 'Share the invitation link' });
	const link = await share.getByLabel('Invitation link').inputValue();
	expect(link).toBe(await emailedLink(email));

	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await share.getByRole('button', { name: 'Copy link' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Link copied.' })).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

	const admin = await newSession(browser, link);
	await expect(admin.getByRole('heading', { name: 'Join Share Salon' })).toBeVisible();
});
