import { expect, test } from '@playwright/test';

test('the app has a manifest and icons, so it can be added to a home screen', async ({
	page,
	request
}) => {
	await page.goto('/login');

	const href = await page.locator('link[rel="manifest"]').getAttribute('href');
	const manifest = await (await request.get(href as string)).json();
	expect(manifest).toMatchObject({
		name: 'Chairside',
		display: 'standalone',
		start_url: '/dashboard'
	});

	for (const icon of manifest.icons as { src: string }[]) {
		const response = await request.get(icon.src);
		expect(response.status(), icon.src).toBe(200);
		expect(response.headers()['content-type'], icon.src).toBe('image/png');
	}
	expect((await request.get('/apple-touch-icon.png')).status()).toBe(200);
});

test('Chromium considers the app installable', async ({ page, browserName }) => {
	test.skip(browserName !== 'chromium', 'Installability is a Chromium check');
	await page.goto('/login');
	await page.waitForLoadState('networkidle');

	const session = await page.context().newCDPSession(page);
	const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');

	expect(installabilityErrors).toEqual([]);
});
