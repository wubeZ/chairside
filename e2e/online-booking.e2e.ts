import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createOwner } from './helpers';

test('an owner turns online booking on at a suggested address', async ({ page }) => {
	// Addresses are unique across salons, and the test database outlives each run.
	const suffix = randomUUID().slice(0, 8);
	const slug = `booking-salon-${suffix}`;
	await createOwner(page, `Booking Salon ${suffix}`);
	await page.getByRole('link', { name: 'Online booking' }).click();
	await expect(page).toHaveURL('/settings/online-booking');

	// The address is suggested from the salon's name.
	await expect(page.getByLabel('Address')).toHaveValue(slug);
	await expect(page.getByText(`/book/${slug}`)).toBeVisible();

	// It can't be switched on without an address.
	await page.getByLabel('Address').fill('');
	await page.getByLabel('Take bookings online').check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Choose an address before turning online booking on.')).toBeVisible();

	await page.getByLabel('Address').fill('Bad Address!');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Use 3 to 40 lowercase letters')).toBeVisible();

	await page.getByLabel('Address').fill(slug);
	await page.getByLabel('Earliest booking').selectOption({ label: '1 hour' });
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.reload();
	await expect(page.getByLabel('Take bookings online')).toBeChecked();
	await expect(page.getByLabel('Earliest booking')).toHaveValue('60');
	await expect(page.getByRole('link', { name: 'Open your booking page' })).toHaveAttribute(
		'href',
		`/book/${slug}`
	);
});
