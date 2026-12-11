import { expect, test, type Page } from '@playwright/test';
import { createOwner } from './helpers';

const DATE = '2030-01-08';

async function addClient(page: Page, firstName: string, phone: string) {
	await page.goto('/clients/new');
	await page.getByLabel('First name').fill(firstName);
	await page.getByLabel('Last name').fill('Doe');
	await page.getByLabel('Phone').fill(phone);
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
}

async function book(page: Page, firstName: string, time: string) {
	await page.goto(`/calendar/new?date=${DATE}&time=${time}`);
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Search clients').fill(firstName);
	await page.getByRole('button', { name: `Choose ${firstName} Doe` }).click();
	await page.getByLabel(/Dry cut/).check();
	await page.getByLabel('Stylist').selectOption({ label: 'Sam Rivera' });
	await page.getByRole('button', { name: 'Book appointment' }).click();
	const anyway = page.getByRole('button', { name: 'Book anyway' });
	await expect(anyway.or(page.getByRole('link', { name: 'Week', exact: true }))).toBeVisible();
	if (await anyway.isVisible()) await anyway.click();
	await expect(page).toHaveURL(/\/calendar\?date=/);
}

test('reminders open WhatsApp or text messaging, and can be marked sent', async ({ page }) => {
	await createOwner(page, 'Reminder Salon');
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

	await addClient(page, 'Jane', '+1 555 010 0100');
	await addClient(page, 'Sam', '555 0199');
	await book(page, 'Jane', '10:00');
	await book(page, 'Sam', '11:00');

	await page.getByRole('link', { name: 'Reminders' }).click();
	await page.getByLabel('Appointments on').fill(DATE);
	await page.getByRole('button', { name: 'Show' }).click();
	await expect(page.getByText('0 of 2 sent')).toBeVisible();

	const whatsApp = page.getByRole('link', { name: 'Send WhatsApp reminder to Jane Doe' });
	const href = (await whatsApp.getAttribute('href')) as string;
	expect(href).toMatch(/^https:\/\/wa\.me\/15550100100\?text=/);
	const message = new URL(href).searchParams.get('text') ?? '';
	expect(message).toContain('Hi Jane');
	expect(message).toContain('Reminder Salon Downtown');
	expect(message).toContain('10:00 AM');

	// A local number has no country code, so only a text message is offered.
	await expect(page.getByRole('link', { name: 'Send WhatsApp reminder to Sam Doe' })).toHaveCount(
		0
	);
	await expect(
		page.getByRole('link', { name: 'Send text message reminder to Sam Doe' })
	).toHaveAttribute('href', /^sms:5550199\?&body=/);
	await expect(page.getByText('save the number with its country code')).toBeVisible();

	await page.getByRole('button', { name: 'Mark reminder to Jane Doe as sent' }).click();
	await expect(page.getByText('1 of 2 sent')).toBeVisible();
	await page.reload();
	await expect(page.getByText('1 of 2 sent')).toBeVisible();

	await page.getByRole('button', { name: 'Mark reminder to Jane Doe as not sent' }).click();
	await expect(page.getByText('0 of 2 sent')).toBeVisible();
});

test('a day with nothing booked says so', async ({ page }) => {
	await createOwner(page, 'Quiet Salon');
	await page.goto('/reminders?date=2030-01-08');

	await expect(page.getByText('No booked appointments on this day.')).toBeVisible();
});

test('a salon turns on reminder emails, and a client can opt out', async ({ page }) => {
	await createOwner(page, 'Email Reminder Salon');

	await page.goto('/reminders');
	await expect(page.getByText('Nothing is sent automatically.')).toBeVisible();

	await page.goto('/settings/company');
	await expect(page.getByLabel('Reminder emails')).toHaveValue('');
	await page.getByLabel('Reminder emails').selectOption({ label: 'The day before' });
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
	await page.reload();
	await expect(page.getByLabel('Reminder emails')).toHaveValue('24');

	await page.goto('/reminders');
	await expect(page.getByText(/get a reminder email automatically/)).toBeVisible();

	// Clients get them unless someone unticks the box.
	await page.goto('/clients/new');
	await page.getByLabel('First name').fill('Ada');
	await page.getByLabel('Email', { exact: true }).fill('ada@example.test');
	await expect(page.getByLabel('Email appointment reminders')).toBeChecked();
	await page.getByLabel('Email appointment reminders').uncheck();
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
	await page.goto(`${page.url()}/edit`);
	await expect(page.getByLabel('Email appointment reminders')).not.toBeChecked();
	await page.getByLabel('Email appointment reminders').check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
	await page.goto(`${page.url()}/edit`);
	await expect(page.getByLabel('Email appointment reminders')).toBeChecked();
});
