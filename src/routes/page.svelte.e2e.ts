import { expect, test } from '@playwright/test';

test('home page loads with its title and heading', async ({ page }) => {
	await page.goto('/');

	await expect(page).toHaveTitle('Salon CRM');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Salon CRM');
});
