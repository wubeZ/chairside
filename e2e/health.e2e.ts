import { expect, test } from '@playwright/test';

test('the health check reports the database is reachable, without signing in', async ({
	request
}) => {
	const response = await request.get('/health', { maxRedirects: 0 });

	expect(response.status()).toBe(200);
	expect(await response.json()).toEqual({ status: 'ok' });
	expect(response.headers()['cache-control']).toBe('no-store');
});
