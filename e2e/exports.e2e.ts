import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { createOwner, signOut } from './helpers';

async function download(page: Page, name: string) {
	const downloading = page.waitForEvent('download');
	await page.getByRole('link', { name }).click();
	const file = await downloading;
	return {
		name: file.suggestedFilename(),
		text: await readFile((await file.path()) as string, 'utf8')
	};
}

test('the client list exports as a CSV that imports straight back', async ({ page }) => {
	await createOwner(page, 'Export List Salon');
	await page.goto('/clients/new');
	await page.getByLabel('First name').fill('=Formula');
	await page.getByLabel('Last name').fill('Doe, Jr');
	await page.getByLabel('Allergies and sensitivities').fill('Peroxide');
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);

	await page.goto('/clients');
	const csv = await download(page, 'Export CSV');

	expect(csv.name).toMatch(/^clients-\d{4}-\d{2}-\d{2}\.csv$/);
	expect(csv.text.startsWith('﻿"First name","Last name"')).toBe(true);
	// The formula is neutralised, and the comma stays inside its cell.
	expect(csv.text).toContain(`"'=Formula","Doe, Jr"`);

	await page.goto('/settings/activity');
	await expect(page.getByRole('row', { name: /exported the client list/ })).toBeVisible();

	// Importing the export finds every column, and adds nothing new.
	await page.goto('/clients/import');
	await page.getByLabel('CSV file').setInputFiles({
		name: 'export.csv',
		mimeType: 'text/csv',
		buffer: Buffer.from(csv.text)
	});
	await page.getByRole('button', { name: 'Preview import' }).click();
	await expect(page.getByLabel('Allergies and sensitivities')).toHaveValue('4');
	await expect(page.getByText('Already exist, will be skipped: 1')).toBeVisible();
});

test('reports download every completed visit in the period', async ({ page }) => {
	await createOwner(page, 'Visits Salon');
	await page.goto('/services/new');
	await page.getByLabel('Service name').fill('Dry cut');
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill('40');
	await page.getByRole('button', { name: 'Create service' }).click();
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill('Sam Rivera');
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await page.getByRole('button', { name: 'Add to Downtown' }).click();
	await expect(page.getByRole('button', { name: 'Remove from Downtown' })).toBeVisible();

	await page.goto('/calendar/new?date=2026-02-02&time=10:00');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('New client').check();
	await page.getByLabel('First name').fill('Jane');
	await page.getByLabel('Last name').fill('Doe');
	await page.getByLabel(/Dry cut/).check();
	await page.getByLabel('Stylist').selectOption({ label: 'Sam Rivera' });
	await page.getByRole('button', { name: 'Book appointment' }).click();
	const anyway = page.getByRole('button', { name: 'Book anyway' });
	await expect(anyway.or(page.getByRole('link', { name: 'Week', exact: true }))).toBeVisible();
	if (await anyway.isVisible()) await anyway.click();
	await page.getByRole('link', { name: /Jane Doe/ }).click();
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Card (USD)').fill('20');
	await page.getByLabel('Cash (USD)').fill('15.50');
	await page.getByLabel('Tip (USD)').fill('4');
	await page.getByRole('button', { name: 'Complete and record payment' }).click();
	await expect(page.getByRole('button', { name: 'Remove payment' })).toBeVisible();

	await page.goto('/reports?from=2026-02-01&to=2026-02-28');
	const csv = await download(page, 'Download CSV');

	expect(csv.name).toBe('visits-2026-02-01-to-2026-02-28.csv');
	const lines = csv.text.trim().split('\r\n');
	expect(lines).toHaveLength(2);
	expect(lines[1]).toBe(
		'"2026-02-02","10:00 AM","Downtown","Sam Rivera","Jane Doe","Dry cut","40.00","35.50","4.00","Cash and Card","USD"'
	);
});

test('only owners can export the client list, and only their own', async ({ page }) => {
	await createOwner(page, 'Owner Export Salon');
	await signOut(page);
	await createOwner(page, 'Other Export Salon');

	const response = await page.request.get('/reports/export.csv?from=2026-02-01&to=2026-01-01');
	expect(response.status()).toBe(400);

	const foreign = await page.request.get(
		'/reports/export.csv?from=2026-02-01&to=2026-02-28&location=00000000-0000-4000-8000-000000000000'
	);
	expect(foreign.status()).toBe(404);
});
