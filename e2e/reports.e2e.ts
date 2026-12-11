import { expect, test, type Page } from '@playwright/test';
import { acceptConfirmations, chooseLocation, createOwner, signIn, signOut } from './helpers';

async function addService(page: Page, name: string, price: string) {
	await page.goto('/services/new');
	await page.getByLabel('Service name').fill(name);
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill(price);
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');
}

async function addStylist(page: Page, name: string, location: string) {
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill(name);
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
	await page.getByRole('button', { name: `Add to ${location}` }).click();
	await expect(page.getByRole('button', { name: `Remove from ${location}` })).toBeVisible();
}

/** Books, and completes with a payment when an amount is given. Returns the appointment page. */
async function visit(
	page: Page,
	options: {
		client: string;
		stylist: string;
		service: string;
		date: string;
		time?: string;
		amount?: string;
		tip?: string;
	}
) {
	await page.goto('/calendar/new');
	await page.waitForLoadState('networkidle');
	const [firstName, lastName] = options.client.split(' ') as [string, string];
	await page.getByLabel('New client').check();
	await page.getByLabel('First name').fill(firstName);
	await page.getByLabel('Last name').fill(lastName);
	await page.getByLabel(new RegExp(options.service)).check();
	await page.getByLabel('Stylist').selectOption({ label: options.stylist });
	await page.getByLabel('Date').fill(options.date);
	await page.getByLabel('Start time').fill(options.time ?? '10:00');
	await page.getByRole('button', { name: 'Book appointment' }).click();

	// Sundays and late times raise a warning first, which these flows don't care about.
	const anyway = page.getByRole('button', { name: 'Book anyway' });
	const calendar = page.getByRole('link', { name: 'Week', exact: true });
	await expect(anyway.or(calendar)).toBeVisible();
	if (await anyway.isVisible()) await anyway.click();
	await expect(page).toHaveURL(/\/calendar\?date=/);

	if (options.amount !== undefined) {
		await page
			.getByRole('link', { name: new RegExp(options.client) })
			.first()
			.click();
		await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
		await page.waitForLoadState('networkidle');
		await page.getByLabel('Card (USD)').fill(options.amount);
		if (options.tip) await page.getByLabel('Tip (USD)').fill(options.tip);
		await page.getByRole('button', { name: 'Complete and record payment' }).click();
		await expect(page.getByRole('button', { name: 'Remove payment' })).toBeVisible();
	}
}

const statValue = (page: Page, label: string) =>
	page
		.locator('dl > div')
		.filter({ has: page.getByText(label, { exact: true }) })
		.locator('dd')
		.first();

test('reports show revenue, stylists, services and clients for a period', async ({ page }) => {
	await createOwner(page, 'Report Salon');
	await addService(page, 'Dry cut', '40');
	await addStylist(page, 'Sam Rivera', 'Downtown');
	await addStylist(page, 'Alex Kim', 'Downtown');

	await visit(page, {
		client: 'Jane Doe',
		stylist: 'Sam Rivera',
		service: 'Dry cut',
		date: '2026-02-02',
		amount: '35.50',
		tip: '6'
	});
	await visit(page, {
		client: 'Priya Shah',
		stylist: 'Alex Kim',
		service: 'Dry cut',
		date: '2026-02-03',
		amount: '40'
	});
	await visit(page, {
		client: 'Future Person',
		stylist: 'Alex Kim',
		service: 'Dry cut',
		date: '2030-02-03'
	});

	await page.getByRole('link', { name: 'Reports' }).click();
	await page.getByLabel('From').fill('2026-02-01');
	await page.getByLabel('To', { exact: true }).fill('2026-02-28');
	await page.getByRole('button', { name: 'Apply' }).click();
	await expect(page).toHaveURL(/from=2026-02-01&to=2026-02-28/);

	// With only one location, there's no switcher to mention.
	await expect(page.getByText('location switcher')).toHaveCount(0);

	// The tip is shown beside revenue, not in it.
	await expect(statValue(page, 'Revenue')).toHaveText('$75.50');
	await expect(page.getByText('Plus $6.00 in tips')).toBeVisible();
	await expect(statValue(page, 'Completed')).toHaveText('2');
	await expect(statValue(page, 'Average per visit')).toHaveText('$37.75');
	await expect(statValue(page, 'New clients')).toHaveText('2');

	const stylists = page.getByRole('region', { name: 'By stylist' });
	await expect(stylists.getByRole('row').nth(1)).toContainText('Alex Kim');
	await expect(stylists.getByRole('row').nth(1)).toContainText('$40.00');
	await expect(stylists.getByRole('row').nth(2)).toContainText('$35.50');
	await expect(stylists.getByRole('cell').last()).toHaveText('$6.00');
	// Each stylist's share of the period's $75.50.
	await expect(stylists.getByRole('row').nth(1)).toContainText('53%');
	await expect(stylists.getByRole('row').nth(2)).toContainText('47%');

	const services = page.getByRole('region', { name: 'Top services' });
	await expect(services.getByRole('row', { name: /Dry cut/ })).toContainText('$80.00');

	// The chart has the same data as a table, for anyone who can't use the chart.
	const chart = page.getByRole('region', { name: 'Revenue over time' });
	await expect(chart.getByRole('img', { name: /totalling \$75\.50/ })).toBeVisible();
	await chart.getByText('View as table').click();
	await expect(chart.getByRole('row', { name: /Feb 2.*\$35\.50/ })).toBeVisible();

	// A quick range shows when it's the one in use.
	const ranges = page.getByRole('navigation', { name: 'Quick ranges' });
	await expect(ranges.locator('[aria-current="page"]')).toHaveCount(0);
	await ranges.getByRole('link', { name: 'This year' }).click();
	await expect(ranges.getByRole('link', { name: 'This year' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(ranges.locator('[aria-current="page"]')).toHaveCount(1);

	// An empty period is calm, not broken.
	await page.goto('/reports?from=2020-01-01&to=2020-01-31');
	await expect(page.getByText('No revenue in this period.')).toBeVisible();
	await expect(statValue(page, 'Average per visit')).toHaveText('$0.00');
});

test('removing a payment takes it out of revenue', async ({ page }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Remove Salon');
	await addService(page, 'Dry cut', '40');
	await addStylist(page, 'Sam Rivera', 'Downtown');
	await visit(page, {
		client: 'Jane Doe',
		stylist: 'Sam Rivera',
		service: 'Dry cut',
		date: '2026-02-02',
		amount: '40'
	});
	const appointmentUrl = page.url();

	await page.goto('/reports?from=2026-02-01&to=2026-02-28');
	await expect(statValue(page, 'Revenue')).toHaveText('$40.00');

	await page.goto(appointmentUrl);
	await page.getByRole('button', { name: 'Remove payment' }).click();
	await expect(page.getByText('No payment recorded')).toBeVisible();

	await page.goto('/reports?from=2026-02-01&to=2026-02-28');
	await expect(statValue(page, 'Revenue')).toHaveText('$0.00');
});

test('a chain sees company totals, a comparison, and can filter to one location', async ({
	page
}) => {
	await createOwner(page, 'Report Chain', 'Downtown');
	await addService(page, 'Dry cut', '40');
	await page.goto('/settings/locations/new');
	await page.getByLabel('Location name').fill('Uptown');
	await page.getByRole('button', { name: 'Create location' }).click();
	await expect(page).toHaveURL('/settings/locations');
	await addStylist(page, 'Sam Rivera', 'Downtown');
	await addStylist(page, 'Alex Kim', 'Uptown');

	await page.goto('/dashboard');
	await chooseLocation(page, { label: 'Downtown' });
	await expect(page.getByText(/ at Downtown\. /)).toBeVisible();
	await visit(page, {
		client: 'Jane Doe',
		stylist: 'Sam Rivera',
		service: 'Dry cut',
		date: '2026-02-02',
		amount: '30'
	});

	await page.goto('/dashboard');
	await chooseLocation(page, { label: 'Uptown' });
	await expect(page.getByText(/ at Uptown\. /)).toBeVisible();
	await visit(page, {
		client: 'Priya Shah',
		stylist: 'Alex Kim',
		service: 'Dry cut',
		date: '2026-02-02',
		amount: '50'
	});

	await page.goto('/reports?from=2026-02-01&to=2026-02-28');
	await expect(statValue(page, 'Revenue')).toHaveText('$50.00');
	await expect(page.getByText('Uptown only.')).toBeVisible();

	const comparison = page.getByRole('region', { name: 'By location' });
	await expect(comparison.getByRole('row', { name: /Downtown/ })).toContainText('$30.00');
	await expect(comparison.getByRole('row', { name: /Uptown/ })).toContainText('$50.00');

	await chooseLocation(page, { label: 'All locations' });
	await expect(page).toHaveURL(/from=2026-02-01/);
	await expect(statValue(page, 'Revenue')).toHaveText('$80.00');
	await expect(page.getByText('All locations', { exact: true }).last()).toBeVisible();
});

test('the dashboard shows today, and the client’s history shows what was paid', async ({
	page
}) => {
	await createOwner(page, 'Today Salon');
	await addService(page, 'Dry cut', '40');
	await addStylist(page, 'Sam Rivera', 'Downtown');

	await page.goto('/dashboard');
	await expect(
		page.getByText('0 booked today, 0 still to come, $0.00 taken so far.')
	).toBeVisible();
	await expect(page.getByText('Nothing is booked today.')).toBeVisible();

	const now = new Date();
	const pad = (value: number) => String(value).padStart(2, '0');
	const today = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');

	// The second visit has to still be ahead when the dashboard loads, so it starts at least
	// 10 minutes from now, on the start time field's 5-minute steps. Near midnight there's no
	// such time left today.
	const fiveMinutes = 5 * 60_000;
	const later = new Date(Math.ceil((now.getTime() + 2 * fiveMinutes) / fiveMinutes) * fiveMinutes);
	test.skip(later.getDate() !== now.getDate(), 'Too close to midnight to book a later visit today');

	// Midnight today has always already started, so this can always be completed.
	await visit(page, {
		client: 'Jane Doe',
		stylist: 'Sam Rivera',
		service: 'Dry cut',
		date: today,
		time: '00:00',
		amount: '40'
	});
	await visit(page, {
		client: 'Priya Shah',
		stylist: 'Sam Rivera',
		service: 'Dry cut',
		date: today,
		time: `${pad(later.getHours())}:${pad(later.getMinutes())}`
	});

	await page.goto('/dashboard');
	await expect(
		page.getByText('2 booked today, 1 still to come, $40.00 taken so far.')
	).toBeVisible();
	// The whole day shows, done and to come, with the finished visit marked.
	const todayList = page.getByRole('region', { name: 'Today' });
	await expect(todayList.getByRole('row', { name: /Jane Doe/ })).toContainText('Completed');
	await expect(todayList.getByRole('row', { name: /Priya Shah/ })).toBeVisible();

	await page.goto('/clients');
	await page.getByRole('link', { name: 'View Jane Doe' }).click();
	const row = page
		.getByRole('region', { name: 'Visit history' })
		.getByRole('row', { name: /Sam Rivera/ });
	await expect(row).toContainText('$40.00 (Card)');
});

test('one company’s revenue never appears in, or changes through, another company', async ({
	page
}) => {
	const ownerEmail = await createOwner(page, 'Rich Salon');
	await addService(page, 'Dry cut', '40');
	await addStylist(page, 'Sam Rivera', 'Downtown');
	await visit(page, {
		client: 'Jane Doe',
		stylist: 'Sam Rivera',
		service: 'Dry cut',
		date: '2026-02-02',
		amount: '999'
	});
	const url = page.url();

	await signOut(page);
	await createOwner(page, 'New Salon');

	await page.goto('/reports?from=2026-02-01&to=2026-02-28');
	await expect(statValue(page, 'Revenue')).toHaveText('$0.00');
	await expect(page.getByText('Sam Rivera')).toHaveCount(0);

	// Row-level security hides the payment, so this removes nothing.
	await page.request.post(`${url}?/removePayment`, {
		form: { confirm: '1' },
		headers: { origin: new URL(page.url()).origin, accept: 'application/json' }
	});

	await signOut(page);
	await signIn(page, ownerEmail);
	await expect(page).toHaveURL('/dashboard');
	await page.goto('/reports?from=2026-02-01&to=2026-02-28');
	await expect(statValue(page, 'Revenue')).toHaveText('$999.00');
});
