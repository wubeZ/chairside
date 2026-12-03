#!/usr/bin/env node
/**
 * Takes the README screenshots of the demo salon, in light and dark mode, into
 * docs/screenshots. Run `npm run db:seed` first, then start the app with `npm run dev` and run:
 *
 *   npm run screenshots
 *
 * SCREENSHOTS_URL changes the address, which is http://localhost:5173 by default.
 *
 * Native date fields use the date format of the computer's region, which the browser settings
 * here don't change. Take the screenshots on a computer set to a US region, so the fields match
 * the demo salon's US date format.
 */
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { DEMO_EMAIL, DEMO_PASSWORD } from '../src/lib/demo.ts';

const BASE_URL = process.env.SCREENSHOTS_URL ?? 'http://localhost:5173';
const OUT_DIR = 'docs/screenshots';

/** Each page to capture: a file name, and how to get there from a signed-in dashboard. */
const SHOTS = [
	{ name: 'dashboard', open: (page) => page.goto('/dashboard') },
	{
		name: 'client',
		open: async (page) => {
			await page.goto('/clients');
			await page.locator('main table a').first().click();
			await page.waitForURL(/\/clients\/[\w-]+$/);
		}
	},
	{
		name: 'reports',
		open: async (page) => {
			await page.goto('/reports');
			await page.getByRole('link', { name: 'Last 30 days' }).click();
			await page.waitForURL(/\/reports\?/);
		}
	},
	// Last of the app pages: choosing a location is remembered, which would narrow the others.
	{
		name: 'calendar',
		open: async (page) => {
			await page.goto('/calendar');
			const downtown = page.getByRole('button', { name: 'Downtown' });
			await downtown.click();
			await downtown.waitFor({ state: 'detached' });
		}
	},
	{
		name: 'booking',
		open: async (page) => {
			// The choices are a plain GET form, so open the address it would submit to.
			await page.goto('/book/glow-studio');
			const location = await page.getByLabel('Downtown').inputValue();
			const service = await page.getByLabel('Cut and blow dry').inputValue();
			await page.goto(`/book/glow-studio?location=${location}&service=${service}`);
			// The free times are below the choices, so show the stylist and times instead.
			const times = page.locator('#times-heading');
			await times.waitFor();
			await page.evaluate(() => {
				const stylists = document.querySelector('input[name="stylist"]')?.closest('fieldset');
				stylists?.scrollIntoView({ block: 'start' });
				window.scrollBy(0, -32);
			});
		}
	}
];

async function signIn(page) {
	await page.goto('/login');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Email').fill(DEMO_EMAIL);
	await page.getByLabel('Password').fill(DEMO_PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL('**/dashboard');
}

await mkdir(OUT_DIR, { recursive: true });
const browser = await chromium.launch();

try {
	for (const theme of ['light', 'dark']) {
		const context = await browser.newContext({
			baseURL: BASE_URL,
			viewport: { width: 1280, height: 800 },
			deviceScaleFactor: 2,
			colorScheme: theme,
			// The demo salon's settings, so dates and times look the way its staff see them.
			locale: 'en-US',
			timezoneId: 'America/New_York'
		});
		await context.addCookies([{ name: 'theme', value: theme, url: BASE_URL }]);
		const page = await context.newPage();
		await signIn(page);

		for (const shot of SHOTS) {
			await shot.open(page);
			await page.waitForLoadState('networkidle');
			await page.evaluate(() => document.fonts.ready);
			const path = `${OUT_DIR}/${shot.name}-${theme}.png`;
			await page.screenshot({ path });
			console.log(path);
		}

		await context.close();
	}
} finally {
	await browser.close();
}
