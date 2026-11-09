import { expect, test } from '@playwright/test';
import { createOwner } from './helpers';

const TILE = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8+/btfwAJmQPcTfJtRQAAAABJRU5ErkJggg==',
	'base64'
);

test('pages and the auth API send the security headers', async ({ page }) => {
	for (const path of ['/login', '/api/auth/get-session']) {
		const response = await page.request.get(path);
		const headers = response.headers();

		expect(headers['x-content-type-options'], path).toBe('nosniff');
		expect(headers['x-frame-options'], path).toBe('DENY');
		expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
		expect(headers['strict-transport-security'], path).toContain('max-age=');
	}

	const csp = (await page.request.get('/login')).headers()['content-security-policy'] ?? '';
	expect(csp).toContain("frame-ancestors 'none'");
	expect(csp).toContain("object-src 'none'");
	expect(csp).toContain('https://tile.openstreetmap.org');
});

test('the policy blocks nothing the app itself uses', async ({ page }) => {
	const violations: string[] = [];
	page.on('console', (message) => {
		if (/Content Security Policy|Refused to/i.test(message.text())) violations.push(message.text());
	});
	await page.route('https://tile.openstreetmap.org/**', (route) =>
		route.fulfill({ body: TILE, contentType: 'image/png' })
	);
	await page.route('https://nominatim.openstreetmap.org/**', (route) =>
		route.fulfill({ json: [{ lat: '40.7128', lon: '-74.006' }] })
	);

	await createOwner(page, 'Policy Salon');
	for (const path of ['/dashboard', '/calendar', '/clients', '/reports', '/account']) {
		await page.goto(path);
		await page.waitForLoadState('networkidle');
	}

	await page.goto('/settings/locations');
	await page.getByRole('link', { name: 'Edit Downtown' }).click();
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Address').fill('1 Main Street');
	await page.getByRole('button', { name: 'Find address on map' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Pin placed.' })).toBeVisible();
	await page.getByRole('radio', { name: 'Dark' }).check({ force: true });

	expect(violations).toEqual([]);
});

test('the app can’t be shown inside another site', async ({ page }) => {
	await page.setContent('<iframe src="http://localhost:4173/login" title="frame"></iframe>');
	const frame = page.frameLocator('iframe');

	await expect(frame.getByRole('heading', { name: 'Sign in' })).toHaveCount(0);
});
