import { expect, test, type Page } from '@playwright/test';
import {
	acceptConfirmations,
	chooseLocation,
	createOwner,
	expectNoViolations,
	signOut
} from './helpers';

const MONDAY = '2030-01-07';
const PAST_MONDAY = '2026-01-12';

async function addService(page: Page, name: string, price = '40', minutes = '30') {
	await page.goto('/services/new');
	await page.getByLabel('Service name').fill(name);
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill(price);
	await page.getByLabel('Duration (minutes)').fill(minutes);
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');
}

async function addStylist(page: Page, name: string, locations: string[], services: string[] = []) {
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill(name);
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
	for (const location of locations) {
		await page.getByRole('button', { name: `Add to ${location}` }).click();
		await expect(page.getByRole('button', { name: `Remove from ${location}` })).toBeVisible();
	}
	for (const service of services) await page.getByLabel(service).check();
	if (services.length > 0) {
		await page.getByRole('button', { name: 'Save services' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();
	}
}

async function addClient(page: Page, firstName: string, lastName: string, allergies = '') {
	await page.goto('/clients/new');
	await page.getByLabel('First name').fill(firstName);
	await page.getByLabel('Last name').fill(lastName);
	await page.getByLabel('Allergies and sensitivities').fill(allergies);
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
}

type Booking = {
	client?: string;
	service?: string;
	stylist?: string;
	date?: string;
	time?: string;
};

async function fillBooking(page: Page, booking: Booking = {}) {
	await page.goto('/calendar/new');
	const name = booking.client ?? 'Jane Doe';
	await page.getByLabel('Search clients').fill(name.split(' ')[0] as string);
	await page.getByRole('button', { name: `Choose ${name}` }).click();
	await page.getByLabel(new RegExp(booking.service ?? 'Dry cut')).check();
	await page.getByLabel('Stylist').selectOption({ label: booking.stylist ?? 'Sam Rivera' });
	await page.getByLabel('Date').fill(booking.date ?? MONDAY);
	await page.getByLabel('Start time').fill(booking.time ?? '10:00');
}

async function book(page: Page, booking: Booking = {}) {
	await fillBooking(page, booking);
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(page).toHaveURL(/\/calendar\?date=/);
}

/** A company with one location, a stylist, a service and a client, ready to book. */
async function createSalon(page: Page, company = 'Calendar Salon') {
	await createOwner(page, company);
	await addService(page, 'Dry cut');
	await addStylist(page, 'Sam Rivera', ['Downtown'], ['Dry cut']);
	await addClient(page, 'Jane', 'Doe');
}

test('an appointment is booked and appears in the stylist’s column', async ({ page }) => {
	await createSalon(page);

	await page.getByRole('link', { name: 'Calendar' }).click();
	await expect(page.getByRole('heading', { name: 'Downtown' })).toBeVisible();

	await fillBooking(page);
	await expect(page.getByText('Total: 30 min, $40.00')).toBeVisible();
	await page.getByRole('button', { name: 'Book appointment' }).click();

	await expect(page).toHaveURL(`/calendar?date=${MONDAY}&view=day`);
	const column = page.getByRole('region', { name: 'Sam Rivera' });
	const card = column.getByRole('link', { name: /Jane Doe, Dry cut, Booked/ });
	await expect(card).toBeVisible();

	await card.click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
	await expect(page.getByRole('region', { name: 'When' })).toContainText('$40.00');
});

test('clicking an empty slot starts a booking for that stylist and time', async ({ page }) => {
	await createSalon(page);
	await page.goto(`/calendar?date=${MONDAY}&view=day`);

	await page.getByRole('link', { name: /Book Sam Rivera at 2:30/ }).click({ force: true });

	await expect(page).toHaveURL(/\/calendar\/new/);
	await expect(page.getByLabel('Date')).toHaveValue(MONDAY);
	await expect(page.getByLabel('Start time')).toHaveValue('14:30');
	await expect(page.getByLabel('Stylist')).toHaveValue(/[0-9a-f-]{36}/);
});

test('the booking form suggests the stylist’s free times', async ({ page }) => {
	await createSalon(page);
	await book(page);

	await page.goto('/calendar/new');
	await page.waitForLoadState('networkidle');
	const free = page.getByRole('group', { name: 'Free times' });
	await expect(free).toContainText('Choose services, a stylist and a date');

	await page.getByLabel(/Dry cut/).check();
	await page.getByLabel('Stylist').selectOption({ label: 'Sam Rivera' });
	await page.getByLabel('Date').fill(MONDAY);

	// Sam has Jane at 10:00, so 9:45 would run into her and 10:00 is taken.
	await expect(free.getByRole('button', { name: '9:30 AM', exact: true })).toBeVisible();
	await expect(free.getByRole('button', { name: '9:45 AM', exact: true })).toHaveCount(0);
	await expect(free.getByRole('button', { name: '10:00 AM', exact: true })).toHaveCount(0);

	await free.getByRole('button', { name: /^Show all/ }).click();
	await free.getByRole('button', { name: '2:00 PM', exact: true }).click();
	await expect(page.getByLabel('Start time')).toHaveValue('14:00');
	await expect(free.getByRole('button', { name: '2:00 PM', exact: true })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expectNoViolations(page, 'booking form with free times');
});

test('a stylist can’t be double-booked, and cancelling frees the slot', async ({ page }) => {
	await acceptConfirmations(page);
	await createSalon(page);
	await book(page);

	await fillBooking(page, { time: '10:15' });
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(
		page.getByRole('alert').filter({ hasText: 'already has an appointment' })
	).toBeVisible();
	await expect(page).toHaveURL(/\/calendar\/new/);

	// The form keeps what was entered.
	await expect(page.getByLabel('Start time')).toHaveValue('10:15');

	await page.goto(`/calendar?date=${MONDAY}&view=day`);
	await page.getByRole('link', { name: /Jane Doe, Dry cut/ }).click();
	await page.getByRole('button', { name: 'Cancel appointment' }).click();
	await expect(page.getByText('Reopen this appointment to change it.')).toBeVisible();

	await page.goto(`/calendar?date=${MONDAY}&view=day`);
	await expect(page.getByRole('region', { name: 'Cancelled and no-shows' })).toContainText(
		'Jane Doe'
	);
	await expect(
		page.getByRole('region', { name: 'Sam Rivera' }).getByRole('link', { name: /Jane Doe/ })
	).toHaveCount(0);

	await book(page, { time: '10:15' });
	await expect(
		page.getByRole('region', { name: 'Sam Rivera' }).getByRole('link', { name: /Jane Doe/ })
	).toHaveCount(1);
});

test('out-of-hours bookings and time off warn, but can go ahead', async ({ page }) => {
	await createSalon(page);

	await page.goto('/staff');
	await page.getByRole('link', { name: 'Edit Sam Rivera' }).click();
	await page.getByLabel('First day off').fill(MONDAY);
	await page.getByLabel('Last day off').fill(MONDAY);
	await page.getByRole('button', { name: 'Add time off' }).click();
	await expect(page.getByRole('button', { name: /Remove time off/ })).toBeVisible();

	await fillBooking(page, { time: '20:00' });
	await page.getByRole('button', { name: 'Book appointment' }).click();

	const warning = page.getByRole('alert').filter({ hasText: 'Please check before booking' });
	await expect(warning).toContainText('time off');
	await expect(warning).toContainText("outside the stylist's working hours");
	await expect(warning).toContainText("outside the location's opening hours");
	await expect(page).toHaveURL(/\/calendar\/new/);

	await warning.getByRole('button', { name: 'Book anyway' }).click();
	await expect(page).toHaveURL(`/calendar?date=${MONDAY}&view=day`);

	const column = page.getByRole('region', { name: 'Sam Rivera' });
	await expect(column.getByRole('heading')).toContainText('Time off');
	await expect(column.getByRole('link', { name: /Jane Doe/ })).toBeVisible();
});

test('part-day time off shows in the column and warns only for bookings over it', async ({
	page
}) => {
	await createSalon(page);

	await page.goto('/staff');
	await page.getByRole('link', { name: 'Edit Sam Rivera' }).click();
	await page.getByLabel('First day off').fill(MONDAY);
	await page.getByLabel('Last day off').fill(MONDAY);
	await page.getByLabel('From (optional)').fill('14:00');
	await page.getByLabel('Until (optional)').fill('17:00');
	await page.getByRole('button', { name: 'Add time off' }).click();
	await expect(page.getByRole('button', { name: /Remove time off/ })).toBeVisible();

	// The morning is free as usual.
	await book(page, { time: '10:00' });
	const column = page.getByRole('region', { name: 'Sam Rivera' });
	await expect(column.getByRole('link', { name: /Jane Doe/ })).toBeVisible();
	await expect(column.getByRole('heading')).not.toContainText('Time off');
	await expect(column).toContainText(/Time off\s*2:00\s?–\s?5:00\sPM/);

	await fillBooking(page, { time: '15:00' });
	await page.getByRole('button', { name: 'Book appointment' }).click();
	const warning = page.getByRole('alert').filter({ hasText: 'Please check before booking' });
	await expect(warning).toContainText('time off during this appointment');
});

test('changing a value after a warning means checking again', async ({ page }) => {
	await createSalon(page);
	await fillBooking(page, { time: '20:00' });
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(page.getByRole('button', { name: 'Book anyway' })).toBeVisible();

	await page.getByLabel('Start time').fill('10:00');

	await expect(page.getByRole('button', { name: 'Book anyway' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(page).toHaveURL(`/calendar?date=${MONDAY}&view=day`);
});

test('a walk-in client can be created while booking', async ({ page }) => {
	await createSalon(page);
	await page.goto('/calendar/new');

	await page.getByLabel('New client').check();
	await page.getByLabel('First name').fill('Walk');
	await page.getByLabel('Last name').fill('In');
	await page.getByLabel(/Dry cut/).check();
	await page.getByLabel('Stylist').selectOption({ label: 'Sam Rivera' });
	await page.getByLabel('Date').fill(MONDAY);
	await page.getByLabel('Start time').fill('11:00');
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(page).toHaveURL(`/calendar?date=${MONDAY}&view=day`);

	await page.goto('/clients');
	await expect(page.getByRole('row', { name: /Walk In/ })).toBeVisible();
});

test('allergies are shown while booking and on the appointment', async ({ page }) => {
	await createOwner(page, 'Allergy Salon');
	await addService(page, 'Dry cut');
	await addStylist(page, 'Sam Rivera', ['Downtown'], ['Dry cut']);
	await addClient(page, 'Ana', 'Lopez', 'Peroxide');

	await fillBooking(page, { client: 'Ana Lopez' });
	await expect(page.getByText('Peroxide')).toBeVisible();
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(page).toHaveURL(/\/calendar\?date=/);

	await page.getByRole('link', { name: /Ana Lopez/ }).click();
	await expect(page.getByRole('region', { name: 'Allergies and sensitivities' })).toContainText(
		'Peroxide'
	);
});

test('an appointment is rescheduled, keeping the price it was booked at', async ({ page }) => {
	await createSalon(page);
	await book(page);

	await page.goto('/services');
	await page.getByRole('link', { name: 'Edit Dry cut' }).click();
	await page.getByLabel(/^Price/).fill('99');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.goto(`/calendar?date=${MONDAY}&view=day`);
	await page.getByRole('link', { name: /Jane Doe/ }).click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
	// Typing before the page hydrates would be reset, so wait until it's ready.
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Date').fill('2030-01-08');
	await page.getByLabel('Start time').fill('15:00');
	await expect(page.getByLabel('Date')).toHaveValue('2030-01-08');
	await page.getByRole('button', { name: 'Save changes' }).click();

	await expect(page).toHaveURL('/calendar?date=2030-01-08&view=day');
	await page.getByRole('link', { name: /Jane Doe/ }).click();
	await expect(page.getByRole('region', { name: 'When' })).toContainText('$40.00');
	await expect(page.getByLabel('Start time')).toHaveValue('15:00');

	await page.goto(`/calendar?date=${MONDAY}&view=day`);
	await expect(page.getByRole('link', { name: /Jane Doe/ })).toHaveCount(0);
});

test('completing records a payment, which must be removed before reopening', async ({ page }) => {
	await acceptConfirmations(page);
	await createSalon(page);

	// Past dates can be entered, for example from a paper diary.
	await book(page, { date: PAST_MONDAY });
	await page.getByRole('link', { name: /Jane Doe/ }).click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
	await page.waitForLoadState('networkidle');

	// Card starts from the price, and the server checks what's typed.
	const card = page.getByLabel('Card (USD)');
	await expect(card).toHaveValue('40.00');
	await card.fill('abc');
	await page.getByRole('button', { name: 'Complete and record payment' }).click();
	await expect(page.getByText('Enter a valid price')).toBeVisible();

	// Nothing entered at all.
	await card.fill('');
	await page.getByRole('button', { name: 'Complete and record payment' }).click();
	await expect(page.getByText('Enter what was paid by at least one method.')).toBeVisible();

	// Split between card and cash, with a tip in cash.
	await card.fill('20');
	await page.getByLabel('Cash (USD)').fill('15.50');
	await page.getByLabel('Tip (USD)').fill('5');
	await page.getByLabel('Tip paid by').selectOption('cash');
	await page.getByRole('button', { name: 'Complete and record payment' }).click();

	const status = page.getByRole('region', { name: 'When' });
	await expect(status).toContainText('Completed');
	await expect(page.getByText('$20.00 by Card')).toBeVisible();
	await expect(page.getByText('$15.50 by Cash')).toBeVisible();
	await expect(page.getByText('Plus a $5.00 tip by Cash')).toBeVisible();
	await expect(page.getByRole('region', { name: 'Payment history' })).toContainText(
		'recorded a payment of $35.50 plus a $5.00 tip'
	);
	await expect(page.getByRole('button', { name: 'Mark no-show' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Reopen appointment' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Remove payment' }).click();
	await expect(page.getByText('No payment recorded')).toBeVisible();
	await page.getByRole('button', { name: 'Reopen appointment' }).click();
	await expect(status).toContainText('Booked');

	await page.getByRole('button', { name: 'Mark no-show' }).click();
	await expect(status).toContainText('No-show');
	await expect(page.getByRole('button', { name: /record payment/i })).toHaveCount(0);
});

test('an appointment in the future can’t be completed', async ({ page }) => {
	await createSalon(page);
	await book(page);
	await page.getByRole('link', { name: /Jane Doe/ }).click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);

	await page.getByRole('button', { name: 'Complete and record payment' }).click();

	await expect(page.getByRole('alert').filter({ hasText: "hasn't started yet" })).toBeVisible();
	await expect(page.getByRole('region', { name: 'When' })).toContainText('Booked');
});

test('a location or stylist with upcoming appointments can’t be deactivated', async ({ page }) => {
	await acceptConfirmations(page);
	await createSalon(page);

	await page.goto('/settings/locations/new');
	await page.getByLabel('Location name').fill('Uptown');
	await page.getByRole('button', { name: 'Create location' }).click();
	await expect(page).toHaveURL('/settings/locations');

	await page.goto('/dashboard');
	await chooseLocation(page, { label: 'Downtown' });
	await expect(page.getByLabel('Location', { exact: true })).toHaveValue(/[0-9a-f-]{36}/);
	await book(page);

	await page.goto('/settings/locations');
	await page.getByRole('link', { name: 'Edit Downtown' }).click();
	await page.getByRole('button', { name: 'Deactivate location' }).click();
	await expect(page.getByRole('alert').filter({ hasText: 'upcoming appointments' })).toBeVisible();

	await page.goto('/staff');
	await page.getByRole('link', { name: 'Edit Sam Rivera' }).click();
	await page.getByRole('button', { name: 'Deactivate staff member' }).click();
	await expect(page.getByRole('alert').filter({ hasText: 'upcoming appointments' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Deactivate staff member' })).toBeVisible();
});

test('week view shows the week, and days link to the day view', async ({ page }) => {
	await createSalon(page);
	await book(page, { date: '2030-01-09' });

	await page.getByRole('link', { name: 'Week', exact: true }).click();
	await expect(page).toHaveURL(/view=week/);
	await expect(page.getByRole('columnheader')).toHaveCount(8);

	const row = page.getByRole('row', { name: /Sam Rivera/ });
	await expect(row.getByRole('link', { name: /Jane Doe/ })).toBeVisible();

	await page.getByRole('link', { name: 'Next week' }).click();
	await expect(page).toHaveURL(/date=2030-01-16/);
	await expect(page.getByRole('link', { name: /Jane Doe/ })).toHaveCount(0);

	await page.getByRole('link', { name: 'Previous week' }).click();
	await page.getByRole('link', { name: /Mon.*Jan.*7|Jan.*7.*Mon/ }).click();
	await expect(page).toHaveURL('/calendar?date=2030-01-07&view=day');
});

test('a chain chooses a location, and each location has its own calendar', async ({ page }) => {
	await createSalon(page, 'Chain Calendar');

	await page.goto('/settings/locations/new');
	await page.getByLabel('Location name').fill('Uptown');
	await page.getByRole('button', { name: 'Create location' }).click();
	await expect(page).toHaveURL('/settings/locations');

	await page.goto('/calendar');
	await expect(page.getByRole('heading', { name: 'Choose a location' })).toBeVisible();
	await page.getByRole('button', { name: 'Downtown' }).click();
	await expect(page.getByRole('heading', { name: 'Downtown' })).toBeVisible();

	await book(page);
	await expect(page.getByRole('link', { name: /Jane Doe/ })).toBeVisible();

	await chooseLocation(page, { label: 'Uptown' });
	await expect(page.getByRole('heading', { name: 'Uptown' })).toBeVisible();
	await expect(page.getByText('No stylists work at Uptown yet.')).toBeVisible();
	await expect(page.getByRole('link', { name: /Jane Doe/ })).toHaveCount(0);
});

test('stylists are matched by location, even when two locations share a name', async ({ page }) => {
	await createOwner(page, 'Same Names', 'Branch');
	await addService(page, 'Dry cut');

	await page.goto('/settings/locations/new');
	await page.getByLabel('Location name').fill('Branch');
	await page.getByRole('button', { name: 'Create location' }).click();
	await expect(page).toHaveURL('/settings/locations');

	// Assign the stylist to the first of the two only.
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill('Sam Rivera');
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
	await page.getByRole('button', { name: 'Add to Branch' }).first().click();
	await expect(page.getByRole('button', { name: 'Remove from Branch' })).toHaveCount(1);

	const switcher = page.getByLabel('Location', { exact: true });
	const options = await switcher.getByRole('option', { name: 'Branch' }).all();
	const values = await Promise.all(options.map((option) => option.getAttribute('value')));

	const stylistCounts = [];
	for (const value of values) {
		await page.goto('/dashboard');
		await chooseLocation(page, value as string);
		await page.waitForLoadState('networkidle');
		await page.goto('/calendar/new');
		stylistCounts.push(await page.getByLabel('Stylist').getByRole('option').count());
	}

	// The placeholder option, plus the stylist at only one of the two locations.
	expect(stylistCounts.sort()).toEqual([1, 2]);
});

test('the client’s history shows their appointments', async ({ page }) => {
	await createSalon(page);
	await book(page);

	await page.goto('/clients');
	await page.getByRole('link', { name: 'View Jane Doe' }).click();

	const row = page.getByRole('region', { name: 'Visit history' }).getByRole('row', {
		name: /Sam Rivera/
	});
	await expect(row).toContainText('Downtown');
	await expect(row).toContainText('Dry cut');
	await expect(row).toContainText('$40.00');
	await expect(row).toContainText('Booked');

	await page.getByRole('link', { name: 'Book appointment' }).click();
	await expect(page.getByText('Selected: Jane Doe')).toBeVisible();
});

test('one company can’t reach another company’s appointments or clients', async ({ page }) => {
	await createSalon(page, 'Appointment Owner');
	await book(page);
	await page.getByRole('link', { name: /Jane Doe/ }).click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
	const url = page.url();

	await signOut(page);
	await createOwner(page, 'Appointment Rival');
	const origin = new URL(page.url()).origin;
	const headers = { origin, accept: 'application/json' };

	expect((await page.goto(url))?.status()).toBe(404);

	const status = await page.request.post(`${url}?/setStatus`, {
		form: { status: 'cancelled' },
		headers
	});
	expect(status.status()).toBe(404);

	const search = await page.request.get('/calendar/client-search?q=Jane');
	expect(await search.json()).toEqual([]);
});

test.describe('in a browser in a different time zone', () => {
	test.use({ timezoneId: 'America/New_York' });

	test('times stay in the location’s time zone', async ({ page }) => {
		await createOwner(page, 'Tokyo Salon', 'Tokyo');

		await page.goto('/settings/locations');
		await page.getByRole('link', { name: 'Edit Tokyo' }).click();
		await page.getByLabel('Time zone').selectOption('Asia/Tokyo');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

		await addService(page, 'Dry cut');
		await addStylist(page, 'Sam Rivera', ['Tokyo'], ['Dry cut']);
		await addClient(page, 'Jane', 'Doe');

		await book(page, { time: '09:00' });

		await expect(page.getByText('Asia/Tokyo')).toBeVisible();
		const card = page.getByRole('link', { name: /9:00 AM, Jane Doe/ });
		await expect(card).toBeVisible();

		await card.click();
		await expect(page.getByLabel('Start time')).toHaveValue('09:00');
		await expect(page.getByLabel('Date')).toHaveValue(MONDAY);
	});
});

test('a line marks the current time on today’s calendar only', async ({ page }) => {
	await createSalon(page, 'Now Line Salon');

	// Working hours run past midnight, so the line is always within today's grid.
	await page.goto('/settings/locations');
	await page.getByRole('link', { name: 'Edit Downtown' }).click();
	await page.waitForLoadState('networkidle');
	for (const day of [
		'Monday',
		'Tuesday',
		'Wednesday',
		'Thursday',
		'Friday',
		'Saturday',
		'Sunday'
	]) {
		await page.getByLabel(`Open on ${day}`).check();
		await page.getByLabel(`${day} opening time`).fill('00:00');
		await page.getByLabel(`${day} closing time`).fill('23:59');
	}
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.goto('/calendar');
	await expect(page.locator('[data-now-line]')).toBeVisible();

	await page.goto(`/calendar?date=${MONDAY}&view=day`);
	await expect(page.locator('[data-now-line]')).toHaveCount(0);
});

test('the day sheet lists each stylist’s appointments and prints without the app around it', async ({
	page
}) => {
	await createOwner(page, 'Sheet Salon');
	await addService(page, 'Dry cut');
	await addStylist(page, 'Sam Rivera', ['Downtown'], ['Dry cut']);
	await addClient(page, 'Ana', 'Lopez', 'Peroxide');
	await book(page, { client: 'Ana Lopez' });

	await page.getByRole('link', { name: 'Day sheet' }).click();
	await expect(page).toHaveURL(`/calendar/day-sheet?date=${MONDAY}`);
	const stylist = page.getByRole('region', { name: 'Sam Rivera' });
	await expect(stylist.getByRole('row', { name: /Ana Lopez/ })).toContainText('Dry cut');
	await expect(stylist).toContainText('Allergies: Peroxide');

	await page.emulateMedia({ media: 'print' });
	await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
	await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
	await expect(stylist).toBeVisible();

	await page.emulateMedia({ media: 'screen' });
	await page.goto('/calendar/day-sheet?date=2030-01-08');
	await expect(page.getByText('No appointments on this day.')).toBeVisible();
});

test('the week view starts on the company’s chosen day', async ({ page }) => {
	await createSalon(page, 'Week Start Salon');
	const firstDay = () => page.getByRole('columnheader').nth(1);

	// New US companies start the week on Sunday, as US calendars do.
	await page.goto('/calendar?date=2030-01-09&view=week');
	await expect(firstDay()).toContainText(/Sun/);

	await page.goto('/settings/company');
	await expect(page.getByLabel('First day of the week')).toHaveValue('7');
	await page.getByLabel('First day of the week').selectOption({ label: 'Monday' });
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();

	await page.goto('/calendar?date=2030-01-09&view=week');
	await expect(firstDay()).toContainText(/Mon/);
	await expect(firstDay()).toContainText(/7/);
});

test('an appointment can be dragged to a new time or stylist, with the same checks as the form', async ({
	page
}) => {
	await createSalon(page, 'Drag Salon');
	await addStylist(page, 'Alex Kim', ['Downtown']);
	await addClient(page, 'Ana', 'Lopez');
	await book(page, { time: '10:00' });
	await book(page, { client: 'Ana Lopez', time: '12:00' });

	await page.goto(`/calendar?date=${MONDAY}&view=day`);
	await page.waitForLoadState('networkidle');
	const card = () => page.getByRole('link', { name: /Jane Doe, Dry cut, Booked/ });

	/** Drags the card with the mouse, by some minutes down and some pixels across. */
	async function drag(minutes: number, across = 0) {
		const box = (await card().boundingBox())!;
		const x = box.x + box.width / 2;
		const y = box.y + 8;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x, y + 10, { steps: 2 });
		// 1.25 pixels per minute, as on the day view.
		await page.mouse.move(x + across, y + minutes * 1.25, { steps: 8 });
		await page.mouse.up();
	}

	// An hour later.
	await drag(60);
	await expect(page.getByRole('status').filter({ hasText: 'Appointment moved.' })).toBeVisible();
	await expect(card()).toHaveAccessibleName(/^11:00 AM, Jane Doe/);

	// Onto Ana's 12:00 booking: refused, and nothing changes.
	await drag(60);
	await expect(
		page.getByRole('alert').filter({ hasText: 'already has an appointment at that time' })
	).toBeVisible();
	await expect(card()).toHaveAccessibleName(/^11:00 AM, Jane Doe/);

	// Across to Alex, who doesn't do dry cuts: it asks first, like the form does.
	const alex = (await page.getByRole('region', { name: 'Alex Kim' }).boundingBox())!;
	const from = (await card().boundingBox())!;
	await drag(0, alex.x + alex.width / 2 - (from.x + from.width / 2));
	const dialog = page.getByRole('dialog', { name: 'Move this appointment anyway?' });
	await expect(dialog).toContainText("isn't set up to perform every chosen service");
	await dialog.getByRole('button', { name: 'Move anyway' }).click();
	await expect(
		page.getByRole('region', { name: 'Alex Kim' }).getByRole('link', { name: /Jane Doe/ })
	).toBeVisible();

	// Undo puts it back where it was, without asking again.
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Move undone.' })).toBeVisible();
	await expect(
		page.getByRole('region', { name: 'Alex Kim' }).getByRole('link', { name: /Jane Doe/ })
	).toHaveCount(0);
	await expect(card()).toHaveAccessibleName(/^11:00 AM, Jane Doe/);

	// A plain click still opens the appointment.
	await card().click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
});

test('keyboard shortcuts move around the calendar, and can be turned off', async ({ page }) => {
	await createSalon(page, 'Shortcut Salon');
	await page.goto(`/calendar?date=${MONDAY}&view=day`);
	await page.waitForLoadState('networkidle');

	await page.keyboard.press('ArrowRight');
	await expect(page).toHaveURL(/date=2030-01-08&view=day/);
	await page.keyboard.press('w');
	await expect(page).toHaveURL(/date=2030-01-08&view=week/);
	await page.keyboard.press('d');
	await expect(page).toHaveURL(/date=2030-01-08&view=day/);
	await page.keyboard.press('n');
	await expect(page).toHaveURL(/\/calendar\/new\?date=2030-01-08/);

	// Typing in a field doesn't trigger them.
	await page.goto(`/calendar?date=${MONDAY}&view=day`);
	await page.getByLabel('Go to date').focus();
	await page.keyboard.press('w');
	await expect(page).toHaveURL(/view=day/);

	// ? lists them, and the list turns them off.
	await page.locator('body').click({ position: { x: 1, y: 1 } });
	await page.keyboard.press('?');
	const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
	await expect(dialog).toContainText('New appointment');
	await dialog.getByLabel('Use keyboard shortcuts').uncheck();
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect(dialog).toBeHidden();
	await page.keyboard.press('w');
	await expect(page).toHaveURL(/view=day/);

	// The choice is remembered, and the button turns them back on.
	await page.reload();
	await page.keyboard.press('w');
	await expect(page).toHaveURL(/view=day/);
	await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
	await dialog.getByLabel('Use keyboard shortcuts').check();
	await dialog.getByRole('button', { name: 'Close' }).click();
	await page.keyboard.press('w');
	await expect(page).toHaveURL(/view=week/);
});
