import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { DEMO_EMAIL, DEMO_PASSWORD } from '../src/lib/demo';
import { expectNoViolations } from './helpers';

// The second server in playwright.config.ts runs the same build with DEMO_MODE=true.
const DEMO_URL = 'http://localhost:4174';
test.use({ baseURL: DEMO_URL });

test.beforeAll(() => {
	execFileSync('node', ['scripts/seed-demo.mjs'], {
		env: {
			...process.env,
			DATABASE_ADMIN_URL: 'postgres://root:mysecretpassword@localhost:5432/salon_test'
		},
		stdio: 'ignore'
	});
});

async function signInAsDemo(page: Page) {
	await page.goto('/login');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'Fill in the demo login' }).click();
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL('/dashboard');
}

/** Posts to a form action the way an enhanced form does, and returns SvelteKit's result. */
async function postAction(page: Page, path: string, fields: Record<string, string>) {
	return page.evaluate(
		async ({ path, fields }) => {
			const body = new FormData();
			for (const [name, value] of Object.entries(fields)) body.set(name, value);
			const response = await fetch(path, {
				method: 'POST',
				body,
				headers: { 'x-sveltekit-action': 'true' }
			});
			return response.json();
		},
		{ path, fields }
	);
}

test('the login page offers the shared demo login, and the app says it is a demo', async ({
	page
}) => {
	await page.goto('/login');
	await expect(page.getByText(DEMO_EMAIL)).toBeVisible();
	await expect(page.getByText(DEMO_PASSWORD)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Create an account' })).toHaveCount(0);
	await expectNoViolations(page, 'demo login');

	await signInAsDemo(page);
	await expect(page.getByText('This is a demo with sample data.')).toBeVisible();
	await expectNoViolations(page, 'demo dashboard');
});

test('the demo notices meet WCAG AA in dark mode', async ({ page, context }) => {
	await context.addCookies([{ name: 'theme', value: 'dark', url: DEMO_URL }]);
	await page.goto('/login');
	await expectNoViolations(page, 'demo login, dark');
	await signInAsDemo(page);
	await expectNoViolations(page, 'demo dashboard, dark');
});

test('the home page leads to the demo login instead of sign-up', async ({ page }) => {
	await page.goto('/');
	const tryDemo = page.getByRole('link', { name: 'Try the demo' }).first();
	await expect(tryDemo).toHaveAttribute('href', '/login');
	await expect(page.getByRole('link', { name: 'Create your salon' })).toHaveCount(0);
});

test('sign-up, password reset and invitation pages lead to the login page', async ({ page }) => {
	for (const path of [
		'/signup',
		'/forgot-password',
		'/reset-password?token=example',
		'/invite/not-a-real-token'
	]) {
		await page.goto(path);
		await expect(page, path).toHaveURL('/login');
	}
});

test('the auth API refuses everything but signing in and out', async ({ page }) => {
	const headers = { origin: DEMO_URL };

	const signUp = await page.request.post('/api/auth/sign-up/email', {
		headers,
		data: { name: 'Visitor', email: 'visitor@example.test', password: 'a-long-password-here' }
	});
	expect(signUp.status()).toBe(403);
	expect(await signUp.json()).toMatchObject({ code: 'DEMO_MODE' });

	const reset = await page.request.post('/api/auth/request-password-reset', {
		headers,
		data: { email: DEMO_EMAIL, redirectTo: '/reset-password' }
	});
	expect(reset.status()).toBe(403);

	await signInAsDemo(page);
	for (const [path, data] of [
		['/api/auth/change-password', { currentPassword: DEMO_PASSWORD, newPassword: 'taken-over-1' }],
		['/api/auth/update-user', { name: 'Taken over' }],
		['/api/auth/revoke-other-sessions', {}]
	] as const) {
		const response = await page.request.post(path, { headers, data });
		expect(response.status(), path).toBe(403);
	}

	// The shared password still works for the next visitor.
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL('/login');
	await signInAsDemo(page);
});

test('account and team changes are refused', async ({ page }) => {
	await signInAsDemo(page);

	await page.goto('/account');
	await expect(page.getByText('Account settings are turned off in the demo')).toBeVisible();
	await expect(page.getByLabel('Current password')).toHaveCount(0);
	await expect(page.getByText('Last active')).toHaveCount(0);
	await expectNoViolations(page, 'demo account page');

	const rename = await postAction(page, '/account?/saveProfile', { name: 'Taken over' });
	expect(rename).toMatchObject({ type: 'failure', status: 403 });
	const signOutOthers = await postAction(page, '/account?/signOutOthers', {});
	expect(signOutOthers).toMatchObject({ type: 'failure', status: 403 });

	await page.goto('/settings/team');
	await expect(page.getByText('Invitations are turned off in the demo.')).toBeVisible();
	await expect(page.getByLabel('Email')).toHaveCount(0);

	const invite = await postAction(page, '/settings/team?/invite', {
		email: 'visitor@example.test'
	});
	expect(invite).toMatchObject({ type: 'failure', status: 403 });

	await page.reload();
	await expect(page.getByText('visitor@example.test')).toHaveCount(0);
	await expect(page.getByText('Demo Owner').first()).toBeVisible();
});

test('the online booking page asks visitors not to enter real details', async ({ page }) => {
	await page.goto('/book/glow-studio');
	await expect(
		page.getByText("This is a demo salon. Don't enter real personal details.")
	).toBeVisible();
	await expectNoViolations(page, 'demo booking page');
});
