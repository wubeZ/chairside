import { AxeBuilder } from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type Browser, type Page } from '@playwright/test';

export const PASSWORD = 'a-long-test-password';

const OUTBOX = '.svelte-kit/e2e-outbox.jsonl';

export const uniqueEmail = (label: string) => `${label}-${randomUUID()}@example.test`;

export async function signUp(page: Page, email: string, name = 'Test Owner') {
	await page.goto('/signup');
	await page.getByLabel('Your name').fill(name);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await confirmEmail(page, email);
	await expect(page).toHaveURL('/setup');
}

/**
 * Tests send emails to the outbox, so new accounts confirm their address as they would with an
 * email provider: the page asks them to check their email, and the emailed link signs them in.
 */
export async function confirmEmail(page: Page, email: string) {
	await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
	await page.goto(await emailedLink(email, 'Confirm your email'));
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

/**
 * Adds a staff member from the new staff form, at the given locations and doing the given
 * services, and waits for their page. With no locations given, they're added to none, even in a
 * salon with one location, where the form ticks it already.
 */
export async function addStaffMember(
	page: Page,
	name: string,
	options: { locations?: string[]; services?: string[]; title?: string } = {}
) {
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill(name);
	if (options.title) await page.getByLabel('Job title').fill(options.title);
	const places = page.getByRole('group', { name: 'Works at' });
	for (const box of await places.getByRole('checkbox').all()) await box.uncheck();
	for (const place of options.locations ?? []) {
		await places.getByRole('checkbox', { name: place, exact: true }).first().check();
	}
	const services = page.getByRole('group', { name: 'Services they do' });
	for (const service of options.services ?? []) {
		const escaped = service.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		await services.getByRole('checkbox', { name: new RegExp(`^${escaped}( |$)`) }).check();
	}
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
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

type SentEmail = {
	to: string;
	subject: string;
	text: string;
	calendar?: { method: string; content: string };
};

/**
 * Waits for the newest email sent to an address, optionally with a subject starting with some
 * text, and returns it.
 */
export async function lastEmail(email: string, subject = ''): Promise<SentEmail> {
	const found: { value?: SentEmail } = {};

	await expect
		.poll(async () => {
			const content = await readFile(OUTBOX, 'utf8').catch(() => '');
			found.value = content
				.split('\n')
				.filter(Boolean)
				.map((line) => JSON.parse(line) as SentEmail)
				.filter((message) => message.to === email && message.subject.startsWith(subject))
				.at(-1);
			return found.value;
		})
		.toBeDefined();

	return found.value!;
}

/** Waits for the newest email sent to an address, and returns the link inside it. */
export async function emailedLink(email: string, subject = ''): Promise<string> {
	const link = (await lastEmail(email, subject)).text.match(/https?:\/\/\S+/)?.[0];
	expect(link).toBeDefined();
	return link!;
}

/** Invites someone as an admin from the Team page, which emails them the link. */
export async function invite(page: Page, email: string) {
	await page.goto('/settings/team');
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send invitation' }).click();
	await expect(page.getByRole('status').filter({ hasText: `Invitation sent` })).toBeVisible();
}

/** A second person, in a browser of their own. */
export async function newSession(browser: Browser, url: string) {
	const page = await (await browser.newContext({ baseURL: 'http://localhost:4173' })).newPage();
	await page.goto(url);
	return page;
}

/** Accepts an invitation by creating an account, and confirms its email. */
export async function acceptAsNewUser(
	browser: Browser,
	email: string,
	link: string,
	name = 'New Admin'
) {
	const page = await newSession(browser, link);
	await page.getByLabel('Your name').fill(name);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Create account and join' }).click();
	await confirmEmail(page, email);
	await expect(page).toHaveURL('/dashboard');
	return page;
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

// WCAG 2.2 AA, plus axe's check that all content sits inside a page landmark.
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export async function expectNoViolations(page: Page, label: string) {
	// Scan only once the page has hydrated, or Svelte may still replace what's being checked.
	await page.waitForLoadState('networkidle');
	const { violations } = await new AxeBuilder({ page })
		.withTags(WCAG_AA)
		.withRules(['region'])
		.analyze();
	const summary = violations.map((violation) => ({
		rule: violation.id,
		impact: violation.impact,
		where: violation.nodes.slice(0, 3).map((node) => node.target.join(' ')),
		why: violation.nodes[0]?.failureSummary
	}));

	expect(summary, `Accessibility problems on ${label}`).toEqual([]);
}

/**
 * Chooses a location in the sidebar switcher. The switcher only submits once the page has
 * hydrated, so a choice made before that is silently lost. Submitting loads the page again, and
 * this waits for that too, so the next step can't cancel the switch.
 */
export async function chooseLocation(page: Page, option: string | { label: string }) {
	await page.waitForLoadState('networkidle');
	const reloaded = page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame());
	await page.getByLabel('Location', { exact: true }).selectOption(option);
	await reloaded;
	await page.waitForLoadState('networkidle');
}
