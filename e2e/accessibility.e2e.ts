import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { acceptConfirmations, createOwner, emailedLink, signOut, uniqueEmail } from './helpers';

// WCAG 2.2 AA, plus axe's check that all content sits inside a page landmark.
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page, label: string) {
	// Scan only once the page has hydrated, or Svelte may still replace what's being checked.
	await page.waitForLoadState('networkidle');
	const { violations } = await new AxeBuilder({ page })
		.withTags(WCAG_AA)
		.withRules(['region'])
		.analyze();
	const summary = violations.map((violation) => ({
		rule: violation.id,
		impact: violation.impact,
		where: violation.nodes.slice(0, 3).map((node) => node.target.join(' ')),
		why: violation.nodes[0]?.failureSummary
	}));

	expect(summary, `Accessibility problems on ${label}`).toEqual([]);
}

test('signed-out pages meet WCAG AA', async ({ page }) => {
	for (const path of ['/', '/login', '/signup', '/forgot-password', '/reset-password']) {
		await page.goto(path);
		await expectNoViolations(page, path);
	}

	await page.goto('/reset-password?token=example');
	await expectNoViolations(page, 'reset form');

	await page.goto('/invite/not-a-real-token');
	await expectNoViolations(page, 'invalid invitation');

	await page.goto('/login');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Email').fill('nobody@example.test');
	await page.getByLabel('Password').fill('wrong-password-here');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert').filter({ hasText: 'Incorrect' })).toBeVisible();
	await expectNoViolations(page, 'sign in error');
});

test('every page in the app meets WCAG AA, with real data and error states', async ({ page }) => {
	test.setTimeout(180_000);
	await acceptConfirmations(page);

	await page.goto('/signup');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Your name').fill('Test Owner');
	await page.getByLabel('Email').fill(uniqueEmail('a11y'));
	await page.getByLabel('Password').fill('a-long-test-password');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL('/setup');
	await expectNoViolations(page, 'setup');

	await page.getByLabel('Company name').fill('Access Salon');
	await page.getByLabel('Location name').fill('Downtown');
	await page.getByRole('button', { name: 'Create company' }).click();
	await expect(page).toHaveURL('/dashboard');
	await expectNoViolations(page, 'empty dashboard');

	for (const path of [
		'/services',
		'/staff',
		'/clients',
		'/calendar',
		'/calendar/day-sheet',
		'/clients/due-back',
		'/reports',
		'/settings/activity',
		'/settings/online-booking',
		'/account',
		'/reminders'
	]) {
		await page.goto(path);
		await expectNoViolations(page, `empty ${path}`);
	}

	await page.goto('/settings/locations/new');
	await page.getByLabel('Location name').fill('Uptown');
	await expectNoViolations(page, 'new location');
	await page.getByRole('button', { name: 'Create location' }).click();
	await expect(page).toHaveURL('/settings/locations');
	await expectNoViolations(page, 'locations');

	await page.goto('/dashboard');
	await page.getByLabel('Location', { exact: true }).selectOption({ label: 'Downtown' });
	await expect(page.getByText(/ at Downtown\. /)).toBeVisible();
	await expectNoViolations(page, 'dashboard with switcher');

	await page.goto('/services/new');
	await page.getByLabel('Service name').fill('Dry cut');
	await page.getByLabel('Category').fill('Cuts');
	await page.getByLabel(/^Price/).fill('1,000');
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page.getByText('Enter a valid price')).toBeVisible();
	await expectNoViolations(page, 'service form with an error');
	await page.getByLabel(/^Price/).fill('40');
	await page.getByRole('button', { name: 'Create service' }).click();
	await expect(page).toHaveURL('/services');
	await expectNoViolations(page, 'services');
	await page.getByRole('link', { name: 'Edit Dry cut' }).click();
	await expect(page).toHaveURL(/\/services\/[0-9a-f-]{36}$/);
	await expectNoViolations(page, 'edit service');

	await page.goto('/staff/new');
	await page.getByLabel('Name').fill('Sam Rivera');
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);
	await page.getByRole('button', { name: 'Add to Downtown' }).click();
	await expect(page.getByRole('button', { name: 'Remove from Downtown' })).toBeVisible();
	await page.getByLabel('First day off').fill('2030-02-01');
	await page.getByLabel('Last day off').fill('2030-02-02');
	await page.getByLabel('Note (optional)').fill('Holiday');
	await page.getByRole('button', { name: 'Add time off' }).click();
	await expect(page.getByRole('row', { name: /Holiday/ })).toBeVisible();
	await expectNoViolations(page, 'staff member');
	await page.goto('/staff');
	await expectNoViolations(page, 'staff');

	await page.goto('/clients/new');
	await expectNoViolations(page, 'new client');
	await page.getByLabel('First name').fill('Jane');
	await page.getByLabel('Last name').fill('Doe');
	await page.getByLabel('Allergies and sensitivities').fill('Peroxide');
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
	const clientUrl = page.url();
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Visit date').fill('2026-01-01');
	await page.getByLabel('Formula', { exact: true }).fill('7N');
	await page.getByRole('button', { name: 'Add note' }).click();
	await expect(page.getByRole('button', { name: /Delete note/ })).toBeVisible();
	await expectNoViolations(page, 'client');
	await page.getByRole('link', { name: 'Edit note from Jan 1, 2026' }).click();
	await expect(page.getByRole('button', { name: 'Save note' })).toBeVisible();
	await expectNoViolations(page, 'editing a note');
	await page.keyboard.press('ControlOrMeta+k');
	await page.getByRole('combobox', { name: 'Quick search' }).fill('jane');
	await expect(page.getByRole('option', { name: /Jane Doe/ })).toBeVisible();
	await expectNoViolations(page, 'quick search');
	await page.keyboard.press('Escape');
	await page.goto('/clients');
	await expectNoViolations(page, 'clients');

	await page.goto('/clients/import');
	await page.getByLabel('CSV file').setInputFiles({
		name: 'clients.csv',
		mimeType: 'text/csv',
		buffer: Buffer.from('First name,Email\nSam,sam@example.com\n,x@example.com\nBad,nope\n')
	});
	await page.getByRole('button', { name: 'Preview import' }).click();
	await expect(page.getByText('Ready to import: 1')).toBeVisible();
	await expectNoViolations(page, 'import preview');

	await page.goto('/calendar/new?date=2026-02-02&time=20:00');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Search clients').fill('Jane');
	await page.getByRole('button', { name: 'Choose Jane Doe' }).click();
	await page.getByLabel(/Dry cut/).check();
	await page.getByLabel('Stylist').selectOption({ label: 'Sam Rivera' });
	await page.getByRole('button', { name: 'Book appointment' }).click();
	await expect(page.getByRole('button', { name: 'Book anyway' })).toBeVisible();
	await expectNoViolations(page, 'booking warnings');
	await page.getByRole('button', { name: 'Book anyway' }).click();
	await expect(page).toHaveURL(/\/calendar\?date=2026-02-02/);
	await expectNoViolations(page, 'day view');

	await page.getByRole('link', { name: 'Week', exact: true }).click();
	await expect(page).toHaveURL(/view=week/);
	await expectNoViolations(page, 'week view');

	await page.goto('/calendar?date=2026-02-02&view=day');
	await page.getByRole('link', { name: /Jane Doe/ }).click();
	await expect(page).toHaveURL(/\/calendar\/[0-9a-f-]{36}$/);
	await page.waitForLoadState('networkidle');
	await expectNoViolations(page, 'booked appointment');
	await page.getByRole('button', { name: 'Complete and record payment' }).click();
	await expect(page.getByRole('button', { name: 'Remove payment' })).toBeVisible();
	await expectNoViolations(page, 'paid appointment');

	await page.goto('/calendar/day-sheet?date=2026-02-02');
	await expectNoViolations(page, 'day sheet');

	await page.goto('/reports?from=2026-02-01&to=2026-02-28');
	await page.getByText('View as table').click();
	await expectNoViolations(page, 'reports');

	await page.goto('/settings/activity');
	await expectNoViolations(page, 'activity');
	await page.goto('/settings/company');
	await expectNoViolations(page, 'company settings');

	const invited = uniqueEmail('invited');
	await page.goto('/settings/team');
	await page.getByLabel('Email').fill(invited);
	await page.getByRole('button', { name: 'Send invitation' }).click();
	await expect(page.getByRole('row', { name: new RegExp(invited) })).toBeVisible();
	await expectNoViolations(page, 'team');

	const link = await emailedLink(invited);
	await page.goto(clientUrl);
	await expectNoViolations(page, 'client with history');

	await page.goto('/does-not-exist');
	await expectNoViolations(page, 'not found');

	await page.goto('/dashboard');
	await signOut(page);
	await page.goto(link);
	await expectNoViolations(page, 'invitation');
});

test('the app can be used from the keyboard', async ({ page }) => {
	await createOwner(page, 'Keyboard Salon');
	await page.goto('/clients');

	// The first Tab reveals a link past the navigation, and it moves focus to the content.
	await page.keyboard.press('Tab');
	const skip = page.getByRole('link', { name: 'Skip to main content' });
	await expect(skip).toBeFocused();
	await expect(skip).toBeInViewport();
	await page.keyboard.press('Enter');
	await expect(page.locator('#main-content')).toBeFocused();

	// Tab goes on to the page's own controls, not back through the navigation.
	await page.keyboard.press('Tab');
	// The page header's links come first: clients due back, then the owner's export. The empty
	// list repeats the import and add links further down.
	await expect(page.getByRole('link', { name: 'Due back' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Export CSV' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Import from CSV' }).first()).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Add client' }).first()).toBeFocused();

	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/clients/new');

	await page.getByLabel('First name').focus();
	await page.keyboard.type('Key');
	await page.keyboard.press('Tab');
	await page.keyboard.type('Board');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
	await expect(page.getByRole('heading', { name: 'Key Board' })).toBeVisible();
});

test('form errors are announced and tied to their fields', async ({ page }) => {
	await createOwner(page, 'Announce Salon');
	await page.goto('/clients/new');
	await page.waitForLoadState('networkidle');

	await page.getByLabel('First name').fill('   ');
	await page.getByRole('button', { name: 'Create client' }).click();

	await expect(
		page.getByRole('alert').filter({ hasText: 'This field is required.' })
	).toBeVisible();
	const field = page.getByLabel('First name');
	await expect(field).toHaveAttribute('aria-invalid', 'true');
	await expect(field).toHaveAccessibleDescription('This field is required.');
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('the home page fits without scrolling sideways', async ({ page }) => {
		await page.goto('/');
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(0);
		await expectNoViolations(page, 'home page on a phone');
	});
});

test.describe('on a tablet', () => {
	test.use({ viewport: { width: 820, height: 1180 } });

	test('the app fits, and the calendar scrolls inside its own frame', async ({ page }) => {
		await createOwner(page, 'Tablet Salon');

		for (const path of ['/dashboard', '/clients', '/calendar', '/reports', '/settings/company']) {
			await page.goto(path);
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth
			);
			expect(overflow, `${path} should not scroll sideways`).toBeLessThanOrEqual(0);
		}
	});
});

test.describe('in dark mode', () => {
	test('signed-in and signed-out pages meet WCAG AA', async ({ page, context }) => {
		await context.addCookies([{ name: 'theme', value: 'dark', url: 'http://localhost:4173' }]);

		await page.goto('/login');
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		await expectNoViolations(page, 'dark sign in');
		await page.goto('/');
		await expectNoViolations(page, 'dark home page');

		await createOwner(page, 'Dark Salon');
		await page.goto('/clients/new');
		await page.getByLabel('First name').fill('Jane');
		await page.getByLabel('Allergies and sensitivities').fill('Peroxide');
		await page.getByRole('button', { name: 'Create client' }).click();
		await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
		await expectNoViolations(page, 'dark client');

		for (const path of [
			'/dashboard',
			'/clients',
			'/calendar/day-sheet',
			'/services',
			'/staff',
			'/reports',
			'/settings/team'
		]) {
			await page.goto(path);
			await expectNoViolations(page, `dark ${path}`);
		}

		// Spaces pass the browser's required check, so the server's error is what shows.
		await page.goto('/clients/new');
		await page.waitForLoadState('networkidle');
		await page.getByLabel('First name').fill('   ');
		await page.getByRole('button', { name: 'Create client' }).click();
		await expect(
			page.getByRole('alert').filter({ hasText: 'This field is required.' })
		).toBeVisible();
		await expectNoViolations(page, 'dark form errors');

		await page.getByLabel('First name').fill('Jane');
		await page.getByRole('button', { name: 'Create client' }).click();
		await expect(page.getByRole('button', { name: 'Add anyway' })).toBeVisible();
		await expectNoViolations(page, 'dark duplicate warning');

		// The confirm dialog, open over a client page.
		await page.getByRole('button', { name: 'Add anyway' }).click();
		await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
		await page.waitForLoadState('networkidle');
		await page.getByRole('button', { name: 'Archive client' }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await expectNoViolations(page, 'dark confirm dialog');
	});
});

test('the theme choice is remembered and rendered by the server', async ({ page }) => {
	await createOwner(page, 'Theme Salon');

	await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

	// The server sends the theme in the HTML, so there's no flash of the wrong one.
	const html = await (await page.request.get('/dashboard')).text();
	expect(html).toContain('data-theme="dark"');

	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();

	await page.getByRole('radio', { name: 'Match device' }).check({ force: true });
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', '');
});

test('visitors can choose the theme on the home page, before signing in', async ({ page }) => {
	await page.goto('/');
	await page.waitForLoadState('networkidle');

	await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();

	// The same choice carries on to sign-in.
	await page.getByRole('link', { name: 'Sign in' }).first().click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('the menu opens, closes with Escape, and closes after choosing a page', async ({ page }) => {
		await createOwner(page, 'Phone Salon');
		const nav = page.getByRole('navigation', { name: 'Main' });
		const button = page.getByRole('button', { name: 'Open menu' });

		await expect(nav).toBeHidden();
		await button.click();
		await expect(nav).toBeVisible();
		await expect(button).toHaveAttribute('aria-expanded', 'true');

		await page.keyboard.press('Escape');
		await expect(nav).toBeHidden();
		await expect(button).toBeFocused();

		await button.click();
		await nav.getByRole('link', { name: 'Clients', exact: true }).click();
		await expect(page).toHaveURL('/clients');
		await expect(nav).toBeHidden();

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(0);
	});
});
