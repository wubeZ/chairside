/**
 * Shared by the scripts that capture the README's screenshots and demo GIF: the browser settings
 * and the sign-in to the demo salon from `npm run db:seed`.
 */
import { DEMO_EMAIL, DEMO_PASSWORD } from '../src/lib/demo.ts';

export const BASE_URL = process.env.SCREENSHOTS_URL ?? 'http://localhost:5173';

/** Browser context settings for one theme, `light` or `dark`. */
export function contextOptions(theme, viewport) {
	return {
		baseURL: BASE_URL,
		viewport,
		colorScheme: theme,
		// The demo salon's settings, so dates and times look the way its staff see them.
		locale: 'en-US',
		timezoneId: 'America/New_York'
	};
}

/** Sets the app's own theme cookie, which wins over the browser's colour scheme. */
export async function setTheme(context, theme) {
	await context.addCookies([{ name: 'theme', value: theme, url: BASE_URL }]);
}

export async function signIn(page) {
	await page.goto('/login');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Email').fill(DEMO_EMAIL);
	await page.getByLabel('Password').fill(DEMO_PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL('**/dashboard');
}
