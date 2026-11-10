import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'a-long-test-password';

const OUTBOX = '.svelte-kit/e2e-outbox.jsonl';

export const uniqueEmail = (label: string) => `${label}-${randomUUID()}@example.test`;

export async function signUp(page: Page, email: string, name = 'Test Owner') {
	await page.goto('/signup');
	await page.getByLabel('Your name').fill(name);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL('/setup');
}

export async function setUpCompany(page: Page, companyName: string, locationName = 'Downtown') {
	await page.getByLabel('Company name').fill(companyName);
	await page.getByLabel('Location name').fill(locationName);
	await page.getByRole('button', { name: 'Create company' }).click();
	await expect(page).toHaveURL('/dashboard');
}

export async function createOwner(page: Page, companyName: string, locationName = 'Downtown') {
	const email = uniqueEmail('owner');
	await signUp(page, email);
	await setUpCompany(page, companyName, locationName);
	return email;
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
}

export async function signOut(page: Page) {
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL('/login');
}

/** Waits for the newest email sent to an address and returns the link inside it. */
export async function emailedLink(email: string): Promise<string> {
	const link = { value: '' };

	await expect
		.poll(async () => {
			const content = await readFile(OUTBOX, 'utf8').catch(() => '');
			const messages = content
				.split('\n')
				.filter(Boolean)
				.map((line) => JSON.parse(line) as { to: string; text: string })
				.filter((message) => message.to === email);
			link.value = messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? '';
			return link.value;
		})
		.not.toBe('');

	return link.value;
}

/** For tests about something else: confirms every "Are you sure?" dialog as it appears. */
export async function acceptConfirmations(page: Page) {
	// Only the confirm dialog: other dialogs, such as quick search, have no confirm button.
	const confirmDialog = page
		.getByRole('dialog')
		.filter({ has: page.locator('button[value="confirm"]') });
	await page.addLocatorHandler(confirmDialog, async (dialog) => {
		await dialog.locator('button[value="confirm"]').click();
		await expect(dialog).toBeHidden();
	});
}
