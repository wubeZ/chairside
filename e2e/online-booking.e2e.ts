import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createOwner, emailedLink, lastEmail, uniqueEmail } from './helpers';

test('an owner turns online booking on at a suggested address', async ({ page }) => {
	// Addresses are unique across salons, and the test database outlives each run.
	const suffix = randomUUID().slice(0, 8);
	const slug = `booking-salon-${suffix}`;
	await createOwner(page, `Booking Salon ${suffix}`);
	await page.getByRole('link', { name: 'Online booking', exact: true }).click();
	await expect(page).toHaveURL('/settings/online-booking');

	// The address is suggested from the salon's name.
	await expect(page.getByLabel('Web address')).toHaveValue(slug);
	await expect(page.getByText(`/book/${slug}`)).toBeVisible();

	// It can't be switched on without an address.
	await page.getByLabel('Web address').fill('');
	await page.getByLabel('Take bookings online').check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Choose an address before turning online booking on.')).toBeVisible();

	await page.getByLabel('Web address').fill('Bad Address!');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Use 3 to 40 lowercase letters')).toBeVisible();

	// Saved with booking still off, the owner can preview the page. Nobody else can see it.
	await page.getByLabel('Take bookings online').uncheck();
	await page.getByLabel('Web address').fill(slug);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();
	const preview = page.getByRole('link', { name: 'Preview your booking page' });
	await expect(preview).toHaveAttribute('href', `/book/${slug}`);
	const previewPage = await page.context().newPage();
	await previewPage.goto(`/book/${slug}`);
	await expect(
		previewPage.getByText('Preview. Only you can see this page until you turn on online booking.')
	).toBeVisible();
	await previewPage.close();

	await page.getByLabel('Take bookings online').check();
	await page.getByLabel('Earliest booking').selectOption({ label: '1 hour' });
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Your booking page is live.' })
	).toBeVisible();

	await page.reload();
	await expect(page.getByLabel('Take bookings online')).toBeChecked();
	await expect(page.getByLabel('Earliest booking')).toHaveValue('60');
	await expect(page.getByRole('heading', { name: 'Your booking page is live' })).toBeVisible();
	await expect(page.getByLabel('Booking page link')).toHaveValue(new RegExp(`/book/${slug}$`));
	await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
	await expect(page.getByRole('img', { name: 'QR code for your booking page' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Open your booking page' })).toHaveAttribute(
		'href',
		`/book/${slug}`
	);
	await expectNoViolations(page, 'online booking settings, live');

	// Saving again is an ordinary save.
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible();
});

const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page, label: string) {
	await page.waitForLoadState('networkidle');
	const { violations } = await new AxeBuilder({ page })
		.withTags(WCAG_AA)
		.withRules(['region'])
		.analyze();
	expect(
		violations.map((violation) => ({ rule: violation.id, where: violation.nodes[0]?.target })),
		`Accessibility problems on ${label}`
	).toEqual([]);
}

/** A weekday at least two days ahead, past the default two hours' notice. */
function nextWeekday() {
	const day = new Date();
	day.setDate(day.getDate() + 2);
	while (day.getDay() === 0 || day.getDay() === 6) day.setDate(day.getDate() + 1);
	return [
		day.getFullYear(),
		String(day.getMonth() + 1).padStart(2, '0'),
		String(day.getDate()).padStart(2, '0')
	].join('-');
}

test('a client books online, gets a private link, and cancels with it', async ({
	page,
	browser
}) => {
	const suffix = randomUUID().slice(0, 8);
	const slug = `book-salon-${suffix}`;
	await createOwner(page, `Book Salon ${suffix}`);

	await page.goto('/services/new');
	await page.getByLabel('Service name').fill('Dry cut');
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill('40');
	await page.getByLabel('Duration (minutes)').fill('30');
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');

	// One location, so the form ticks it already. The service is the only step.
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill('Sam Rivera');
	await expect(page.getByRole('checkbox', { name: 'Downtown' })).toBeChecked();
	await page.getByRole('checkbox', { name: /Dry cut/ }).check();
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page.getByText('Sam Rivera can now be booked at Downtown.')).toBeVisible();
	await expect(page.getByText("can't be booked yet")).toBeHidden();

	await page.goto('/settings/online-booking');
	await page.getByLabel('Take bookings online').check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Your booking page is live.' })
	).toBeVisible();

	// The client isn't signed in: a separate browser context, with no cookies.
	const fresh = async () =>
		(await browser.newContext({ baseURL: new URL(page.url()).origin })).newPage();
	const visitor = await fresh();
	await visitor.goto(`/book/${slug}`);
	await expect(
		visitor.getByRole('heading', { level: 1, name: `Book Salon ${suffix}` })
	).toBeVisible();
	await expectNoViolations(visitor, 'booking page');

	// The salon's hours are there to check before choosing a day.
	await visitor.getByText('Opening hours').click();
	await expect(
		visitor.getByRole('definition').filter({ hasText: /9:00\sAM.*6:00\sPM/ })
	).toHaveCount(5);
	await expect(visitor.getByRole('definition').filter({ hasText: 'Closed' })).toHaveCount(1);

	// On a phone, a bar keeps the chosen services and total in view.
	await visitor.setViewportSize({ width: 390, height: 800 });
	await visitor.getByLabel(/Dry cut/).check();
	await expect(visitor.getByText('1 service, 30 min, $40.00')).toBeVisible();
	await expectNoViolations(visitor, 'booking page on a phone');
	await visitor.setViewportSize({ width: 1280, height: 720 });
	await expect(visitor.getByText('1 service, 30 min, $40.00')).toBeHidden();

	const date = nextWeekday();
	await visitor.getByLabel('Day').fill(date);
	await visitor.getByRole('button', { name: 'Show free times' }).click();
	// Times are grouped by part of the day.
	await expect(visitor.getByRole('heading', { name: 'Morning' })).toBeVisible();
	await expect(
		visitor
			.getByRole('list', { name: 'Afternoon' })
			.getByRole('link', { name: '2:00 PM', exact: true })
	).toBeVisible();
	await visitor
		.getByRole('list', { name: 'Morning' })
		.getByRole('link', { name: '9:00 AM' })
		.click();
	await expect(
		visitor.getByText(/Dry cut on .* at 9:00 AM, with any available stylist\./)
	).toBeVisible();
	await expectNoViolations(visitor, 'booking details');

	await visitor.getByLabel('First name').fill('Jane');
	const clientEmail = uniqueEmail('client');
	await visitor.getByLabel('Email').fill(clientEmail);
	await visitor.getByLabel('Phone').fill('555 0100');

	// A bot that fills in the hidden field gets nowhere. People never see it.
	const trap = visitor.locator('input[name="booking_note_2"]');
	await expect(trap).toBeHidden();
	await trap.evaluate((input: HTMLInputElement) => (input.value = 'https://spam.example'));
	await visitor.getByRole('button', { name: 'Book appointment' }).click();
	await expect(visitor.getByText('Choose your services and time again.')).toBeVisible();
	await trap.evaluate((input: HTMLInputElement) => (input.value = ''));

	await visitor.getByRole('button', { name: 'Book appointment' }).click();

	await expect(visitor).toHaveURL(new RegExp(`/book/${slug}/booking/[0-9a-f-]{36}\\.`));
	await expect(visitor.getByRole('heading', { name: "You're booked" })).toBeVisible();
	await expect(visitor.getByText('Sam Rivera')).toBeVisible();

	// The client gets the same private link by email.
	await expect(visitor.getByText("We've emailed you a link to this page.")).toBeVisible();
	expect(await emailedLink(clientEmail, 'Your booking at')).toBe(visitor.url());
	await expectNoViolations(visitor, 'booking confirmation');

	// The email's invitation and the page's links add it to the client's calendar.
	const invite = (await lastEmail(clientEmail, 'Your booking at')).calendar;
	expect(invite?.method).toBe('REQUEST');
	expect(invite?.content).toContain(`SUMMARY:Dry cut at Book Salon ${suffix}`);
	await expect(visitor.getByRole('link', { name: /Google Calendar/ })).toHaveAttribute(
		'href',
		/^https:\/\/calendar\.google\.com\//
	);
	const fileLink = visitor.getByRole('link', { name: /Apple Calendar or Outlook/ });
	const file = await visitor.request.get((await fileLink.getAttribute('href'))!);
	expect(file.headers()['content-type']).toContain('text/calendar');
	expect(await file.text()).toContain('DTSTART:');

	// Nothing is booked today, so the dashboard shows it under "Coming up". It's the salon's first
	// booking, which finishes the setup checklist, and that's said once.
	await page.goto('/dashboard');
	await expect(page.getByRole('heading', { name: 'Your salon is set up' })).toBeVisible();
	const comingUp = page.getByRole('region', { name: 'Coming up' });
	await expect(comingUp.getByRole('listitem').filter({ hasText: 'Jane' })).toContainText(
		'Booked online'
	);
	await expectNoViolations(page, 'dashboard with bookings coming up');
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Your salon is set up' })).toBeHidden();

	// The salon sees it on the calendar, with the client created from the details.
	await page.goto(`/calendar?date=${date}&view=day`);
	const card = page.getByRole('link', { name: /9:00 AM, Jane, Dry cut/ });
	await expect(card).toHaveAccessibleName(/Booked online$/);
	await card.click();
	await expect(page.getByText('Booked online')).toBeVisible();

	// The time is gone for the next client.
	const next = await fresh();
	await next.goto(visitor.url().replace(/\/booking\/.*$/, ''));
	await next.getByLabel(/Dry cut/).check();
	await next.getByLabel('Day').fill(date);
	await next.getByRole('button', { name: 'Show free times' }).click();
	await expect(next.getByRole('link', { name: '9:30 AM' })).toBeVisible();
	await expect(next.getByRole('link', { name: '9:00 AM' })).toHaveCount(0);

	// Cancelling asks first, then frees the time.
	await visitor.getByRole('button', { name: 'Cancel booking' }).click();
	await visitor
		.getByRole('dialog', { name: 'Cancel this booking?' })
		.getByRole('button', { name: 'Cancel booking' })
		.click();
	await expect(visitor.getByRole('heading', { name: 'This booking is cancelled' })).toBeVisible();
	await expect(visitor.getByRole('link', { name: /Google Calendar/ })).toHaveCount(0);
	await next.reload();
	await expect(next.getByRole('link', { name: '9:00 AM' })).toBeVisible();
});

test('a salon that isn’t taking bookings, and a broken link, say so', async ({ page }) => {
	const response = await page.goto(`/book/nobody-${randomUUID().slice(0, 8)}`);
	expect(response?.status()).toBe(404);
	await expect(page.getByText("This salon isn't taking online bookings.")).toBeVisible();
});
