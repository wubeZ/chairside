import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { createOwner, PASSWORD, signIn, signOut, uniqueEmail } from './helpers';

const env = {
	...process.env,
	DATABASE_ADMIN_URL: 'postgres://root:mysecretpassword@localhost:5432/salon_test',
	ORIGIN: 'http://localhost:4173'
};

function resetLink(email: string): string {
	return execFileSync('node', ['scripts/reset-link.mjs', email], { env, encoding: 'utf8' }).trim();
}

test('the support command makes a reset link that works once', async ({ page }) => {
	const email = await createOwner(page, 'Support Salon');
	await signOut(page);

	const link = resetLink(email.toUpperCase());
	expect(link).toMatch(/^http:\/\/localhost:4173\/reset-password\?token=[\w-]+$/);

	await page.goto(link.replace('http://localhost:4173', ''));
	await page.waitForLoadState('networkidle');
	await page.getByLabel('New password').fill('a-password-from-support');
	await page.getByRole('button', { name: 'Save new password' }).click();
	await expect(page).toHaveURL('/login?reset=1');

	await signIn(page, email, PASSWORD);
	await expect(page.getByRole('alert').filter({ hasText: 'Incorrect' })).toBeVisible();
	await signIn(page, email, 'a-password-from-support');
	await expect(page).toHaveURL('/dashboard');
	await signOut(page);

	// Used once, it no longer works.
	await page.goto(link.replace('http://localhost:4173', ''));
	await page.waitForLoadState('networkidle');
	await page.getByLabel('New password').fill('another-password-here');
	await page.getByRole('button', { name: 'Save new password' }).click();
	await expect(page.getByRole('alert').filter({ hasText: 'invalid or has expired' })).toBeVisible();
});

test('the support command refuses an unknown email', () => {
	expect(() => resetLink(uniqueEmail('nobody'))).toThrow();
});
