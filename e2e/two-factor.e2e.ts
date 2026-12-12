import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
	acceptAsNewUser,
	acceptConfirmations,
	createOwner,
	emailedLink,
	expectNoViolations,
	invite,
	lastEmail,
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
	page.getByRole('region', { name: /^Two-factor authentication/ });

const dialog = (page: Page) => page.getByRole('dialog');

/** Saves the backup codes shown in the dialog, and returns them. */
async function saveBackupCodes(page: Page, scan = false) {
	const box = dialog(page);
	await expect(box.getByRole('heading', { name: 'Save your backup codes' })).toBeFocused();
	const codes = (
		await box.getByRole('list', { name: 'Backup codes' }).getByRole('listitem').allTextContents()
	)
		// Each item starts with its number. Only that is cut, because a code can start with a digit.
		.map((item, index) => item.slice(String(index + 1).length).trim());
	expect(codes).toHaveLength(10);
	if (scan) await expectNoViolations(page, 'backup codes');

	// The codes are shown once, so the dialog stays open until they're saved.
	await expect(box.getByRole('button', { name: 'Done' })).toBeDisabled();
	await page.keyboard.press('Escape');
	await expect(box).toBeVisible();

	const download = page.waitForEvent('download');
	await box.getByRole('button', { name: 'Download' }).click();
	const file = await download;
	expect(file.suggestedFilename()).toBe('chairside-backup-codes.txt');
	const text = await readFile((await file.path())!, 'utf8');
	for (const code of codes) expect(text).toContain(code);

	await box.getByLabel("I've saved my backup codes somewhere safe").check();
	await box.getByRole('button', { name: 'Done' }).click();
	await expect(box).toBeHidden();
	return codes;
}

/** Turns it on from Account settings, and returns the key and the backup codes. */
async function turnOnTwoFactor(page: Page, scan = false) {
	await page.goto('/account');
	await twoFactorSection(page).getByRole('button', { name: 'Set up' }).click();
	const box = dialog(page);
	await expect(box.getByLabel('Current password')).toBeFocused();
	if (scan) await expectNoViolations(page, 'two-factor password step');
	await box.getByLabel('Current password').fill(PASSWORD);
	await box.getByRole('button', { name: 'Continue' }).click();

	await expect(box.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
	await expect(box.locator('[aria-current="step"]')).toHaveText('Scan the QR code');
	if (scan) await expectNoViolations(page, 'two-factor setup');
	const key = (await box.getByText(/^[A-Z2-7]{4}( [A-Z2-7]{1,4})+$/).textContent())?.trim() ?? '';

	await box.getByLabel('Code from the app').fill(totpCode(key) === '000000' ? '111111' : '000000');
	await box.getByRole('button', { name: 'Continue' }).click();
	await expect(box.getByRole('alert')).toHaveText("That code isn't right. Check it and try again.");

	await box.getByLabel('Code from the app').fill(totpCode(key));
	await box.getByRole('button', { name: 'Continue' }).click();
	const codes = await saveBackupCodes(page, scan);

	await expect(twoFactorSection(page).getByText('On', { exact: true })).toBeVisible();
	await expect(twoFactorSection(page)).toContainText('10 of 10 backup codes left.');
	return { key, codes };
}

async function enterCode(page: Page, code: string) {
	await page.getByLabel('Code from the app').fill(code);
	await page.getByRole('button', { name: 'Continue' }).click();
}

async function enterBackupCode(page: Page, code: string) {
	await page.getByRole('button', { name: 'Use a backup code' }).click();
	await expect(page.getByRole('heading', { name: 'Enter a backup code' })).toBeVisible();
	await page.getByLabel('Backup code').fill(code);
	await page.getByRole('button', { name: 'Continue' }).click();
}

const WRONG_CODE = "That code isn't right. Check it and try again.";

test('two-factor sign-in asks for a code, and each backup code works once', async ({ page }) => {
	const email = await createOwner(page, 'Secure Salon');
	const { key, codes } = await turnOnTwoFactor(page, true);
	await signOut(page);

	// The password alone is no longer enough.
	await signIn(page, email);
	await expect(page.getByRole('heading', { name: 'Check your authenticator app' })).toBeVisible();
	await expect(page.getByLabel('Code from the app')).toBeFocused();
	await expectNoViolations(page, 'sign in code');
	await page.goto('/dashboard');
	await expect(page).toHaveURL('/login');

	await signIn(page, email);
	await enterCode(page, totpCode(key));
	await expect(page).toHaveURL('/dashboard');
	await signOut(page);

	await signIn(page, email);
	await enterBackupCode(page, codes[0]!);
	await expect(page).toHaveURL('/dashboard');
	await page.goto('/account');
	await expect(twoFactorSection(page)).toContainText('9 of 10 backup codes left.');
	await signOut(page);

	await signIn(page, email);
	await enterBackupCode(page, codes[0]!);
	await expect(page.getByRole('alert')).toHaveText(WRONG_CODE);
	await page.getByRole('button', { name: 'Sign in as someone else' }).click();
	await expect(page.getByLabel('Email')).toHaveValue('');

	// New backup codes replace the old ones.
	await signIn(page, email);
	await enterCode(page, totpCode(key));
	await expect(page).toHaveURL('/dashboard');
	await page.goto('/account');
	await twoFactorSection(page).getByRole('button', { name: 'Get new backup codes' }).click();
	await dialog(page).getByLabel('Current password').fill(PASSWORD);
	await dialog(page).getByRole('button', { name: 'Continue' }).click();
	const fresh = await saveBackupCodes(page);
	await expect(twoFactorSection(page)).toContainText('10 of 10 backup codes left.');
	await signOut(page);
	await signIn(page, email);
	await enterBackupCode(page, codes[1]!);
	await expect(page.getByRole('alert')).toHaveText(WRONG_CODE);
	await page.getByLabel('Backup code').fill(fresh[0]!);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL('/dashboard');

	// Turning it off needs the password, and sign-in goes back to the password alone.
	await page.goto('/account');
	await twoFactorSection(page).getByRole('button', { name: 'Turn off' }).click();
	await dialog(page).getByLabel('Current password').fill('not-the-password');
	await dialog(page).getByRole('button', { name: 'Turn off' }).click();
	await expect(dialog(page).getByRole('alert')).toHaveText('Your current password is incorrect.');
	await dialog(page).getByLabel('Current password').fill(PASSWORD);
	await dialog(page).getByRole('button', { name: 'Turn off' }).click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Two-factor authentication is off.' })
	).toBeVisible();
	await expect(twoFactorSection(page).getByRole('button', { name: 'Set up' })).toBeVisible();

	// Both changes are in the activity log, and the account's owner is told by email.
	await page.goto('/settings/activity');
	await expect(
		page.getByText('Test Owner got new backup codes for two-factor authentication')
	).toBeVisible();
	await expect(page.getByText('Test Owner turned off two-factor authentication')).toBeVisible();
	expect((await lastEmail(email, 'You have new backup codes')).text).toContain('/account');
	expect((await lastEmail(email, 'Two-factor authentication was turned off')).text).toContain(
		'change your password'
	);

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
