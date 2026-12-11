import { createHmac } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
	acceptAsNewUser,
	acceptConfirmations,
	createOwner,
	emailedLink,
	expectNoViolations,
	invite,
	PASSWORD,
	signIn,
	signOut,
	uniqueEmail
} from './helpers';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** The code an authenticator app shows right now for a key, as RFC 6238 describes. */
function totpCode(key: string) {
	const bits = [...key.replace(/\s/g, '')]
		.map((char) => BASE32.indexOf(char).toString(2).padStart(5, '0'))
		.join('');
	const secret = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
	const hash = createHmac('sha1', secret).update(counter).digest();
	const offset = hash.at(-1)! & 15;
	return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const twoFactorSection = (page: Page) =>
	page.getByRole('region', { name: 'Two-factor authentication' });

/** Turns it on from Account settings, and returns the key and the backup codes. */
async function turnOnTwoFactor(page: Page, scan = false) {
	await page.goto('/account');
	const section = twoFactorSection(page);
	await section.getByLabel('Current password').fill(PASSWORD);
	await section.getByRole('button', { name: 'Set up' }).click();

	await expect(
		section.getByRole('img', { name: 'QR code for your authenticator app' })
	).toBeVisible();
	await expect(section.getByRole('heading', { name: /Scan this QR code/ })).toBeFocused();
	if (scan) await expectNoViolations(page, 'two-factor setup');
	const key = (await section.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{1,4})+$/).textContent()) ?? '';

	await section.getByLabel('6-digit code').fill(totpCode(key) === '000000' ? '111111' : '000000');
	await section.getByRole('button', { name: 'Turn on' }).click();
	await expect(section.getByRole('alert')).toHaveText(
		"That code isn't right. Check it and try again."
	);

	await section.getByLabel('6-digit code').fill(totpCode(key));
	await section.getByRole('button', { name: 'Turn on' }).click();
	await expect(section.getByRole('heading', { name: 'Save your backup codes' })).toBeFocused();
	const codes = await section
		.getByRole('list', { name: 'Backup codes' })
		.getByRole('listitem')
		.allTextContents();
	expect(codes).toHaveLength(10);
	if (scan) await expectNoViolations(page, 'backup codes');

	await section.getByRole('button', { name: "I've saved them" }).click();
	await expect(section.getByText('On', { exact: true })).toBeVisible();
	return { key, codes };
}

test('two-factor sign-in asks for a code, and each backup code works once', async ({ page }) => {
	const email = await createOwner(page, 'Secure Salon');
	const { key, codes } = await turnOnTwoFactor(page, true);
	await signOut(page);

	// The password alone is no longer enough.
	await signIn(page, email);
	await expect(page.getByLabel('6-digit code')).toBeFocused();
	await expectNoViolations(page, 'sign in code');
	await page.goto('/dashboard');
	await expect(page).toHaveURL('/login');

	await signIn(page, email);
	await page.getByLabel('6-digit code').fill(totpCode(key));
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL('/dashboard');
	await signOut(page);

	await signIn(page, email);
	await page.getByRole('button', { name: 'Use a backup code instead' }).click();
	await page.getByLabel('Backup code').fill(codes[0]!);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL('/dashboard');
	await signOut(page);

	await signIn(page, email);
	await page.getByRole('button', { name: 'Use a backup code instead' }).click();
	await page.getByLabel('Backup code').fill(codes[0]!);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByRole('alert')).toHaveText(
		"That code isn't right. Check it and try again."
	);
	await page.getByRole('button', { name: 'Start again' }).click();
	await expect(page.getByLabel('Password')).toBeVisible();

	// Turning it off needs the password, and sign-in goes back to the password alone.
	await signIn(page, email);
	await page.getByLabel('6-digit code').fill(totpCode(key));
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL('/dashboard');
	await page.goto('/account');
	const section = twoFactorSection(page);
	await section.getByLabel('Current password').fill('not-the-password');
	await section.getByRole('button', { name: 'Turn off' }).click();
	await expect(section.getByRole('alert')).toHaveText('Your current password is incorrect.');
	await section.getByLabel('Current password').fill(PASSWORD);
	await section.getByRole('button', { name: 'Turn off' }).click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Two-factor authentication is off.' })
	).toBeVisible();
	await expect(section.getByRole('button', { name: 'Set up' })).toBeVisible();

	await signOut(page);
	await signIn(page, email);
	await expect(page).toHaveURL('/dashboard');
});

test('an owner resets two-factor for a team member who lost their phone', async ({
	page,
	browser
}) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Reset Salon');
	const email = uniqueEmail('admin');
	await invite(page, email);
	const admin = await acceptAsNewUser(browser, email, await emailedLink(email));
	await turnOnTwoFactor(admin);

	await page.goto('/settings/team');
	const row = page.getByRole('row', { name: /New Admin/ });
	await expect(row.getByText('Two-factor on')).toBeVisible();
	await expectNoViolations(page, 'team with two-factor');
	await page.getByRole('button', { name: 'Reset two-factor authentication for New Admin' }).click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Two-factor authentication reset for New Admin.' })
	).toBeVisible();
	await expect(row.getByText('Two-factor on')).toHaveCount(0);

	// They're signed out, told by email, and can sign in with their password alone.
	await admin.goto('/dashboard');
	await expect(admin).toHaveURL('/login');
	expect(await emailedLink(email, 'Two-factor authentication was turned off')).toMatch(
		/\/account$/
	);
	await signIn(admin, email);
	await expect(admin).toHaveURL('/dashboard');

	await page.goto('/settings/activity');
	await expect(
		page.getByText('Test Owner reset two-factor authentication for New Admin')
	).toBeVisible();
});
