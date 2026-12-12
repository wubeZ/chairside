import { expect, test, type Page } from '@playwright/test';
import { acceptConfirmations, createOwner, signOut } from './helpers';

async function addClient(page: Page, firstName: string, lastName = '', phone = '') {
	await page.goto('/clients/new');
	await page.getByLabel('First name').fill(firstName);
	await page.getByLabel('Last name').fill(lastName);
	await page.getByLabel('Phone').fill(phone);
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
}

function csv(content: string, name = 'clients.csv') {
	return { name, mimeType: 'text/csv', buffer: Buffer.from(content) };
}

test('a client is created, edited, and allergies stand out', async ({ page }) => {
	await createOwner(page, 'Client Salon');
	await page.getByRole('link', { name: 'Clients', exact: true }).click();
	await expect(page.getByText('No clients yet.')).toBeVisible();

	await addClient(page, 'Jane', 'Doe', '555 0100');
	await expect(page.getByRole('heading', { name: 'Jane Doe' })).toBeVisible();
	await expect(page.getByRole('definition').filter({ hasText: 'Nothing booked' })).toBeVisible();
	await expect(page.getByRole('definition').filter({ hasText: 'None yet' })).toBeVisible();
	await expect(page.getByRole('link', { name: '555 0100' })).toHaveAttribute('href', 'tel:5550100');
	await expect(page.getByRole('region', { name: 'Allergies and sensitivities' })).toHaveCount(0);

	await page.getByRole('link', { name: 'Edit details' }).click();
	await page.getByLabel('Allergies and sensitivities').fill('Peroxide');
	await page.getByLabel('Preferences').fill('Prefers mornings');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);

	await expect(page.getByRole('region', { name: 'Allergies and sensitivities' })).toContainText(
		'Peroxide'
	);
	await expect(page.getByText('Prefers mornings')).toBeVisible();
	await expect(page.getByText('555 0100')).toBeVisible();
});

test('the server rejects invalid client details', async ({ page }) => {
	await createOwner(page, 'Client Validation');
	await page.goto('/clients/new');

	const response = await page.request.post('/clients/new', {
		form: { firstName: 'Jane', email: 'not-an-email' },
		headers: { origin: new URL(page.url()).origin, accept: 'application/json' }
	});
	expect(JSON.parse(await response.text()).type).toBe('failure');

	await page.getByLabel('First name').fill('   ');
	await page.getByRole('button', { name: 'Create client' }).click();
	await expect(page.getByText('This field is required.')).toBeVisible();
});

test('clients can be searched, and search survives in the URL', async ({ page }) => {
	await createOwner(page, 'Search Salon');
	await addClient(page, 'Jane', 'Doe', '+1 (555) 010-0100');
	await addClient(page, 'Sam', 'Ng');

	await page.goto('/clients');
	await expect(page.getByText('2 clients')).toBeVisible();

	await page.getByLabel('Search clients').fill('5550100');
	await page.getByRole('main').getByRole('button', { name: 'Search' }).click();
	await expect(page).toHaveURL(/q=5550100/);
	await expect(page.getByRole('row', { name: /Jane Doe/ })).toBeVisible();
	await expect(page.getByRole('row', { name: /Sam Ng/ })).toHaveCount(0);

	await page.reload();
	await expect(page.getByLabel('Search clients')).toHaveValue('5550100');
	await expect(page.getByRole('row', { name: /Sam Ng/ })).toHaveCount(0);

	await page.getByLabel('Search clients').fill('nobody');
	await page.getByRole('main').getByRole('button', { name: 'Search' }).click();
	await expect(page.getByText('No clients match your search.')).toBeVisible();
});

test('archived clients leave the list but keep their record', async ({ page }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Archive Salon');
	await addClient(page, 'Old', 'Client');
	const url = page.url();

	await page.getByRole('button', { name: 'Archive client' }).click();
	await expect(page.getByText('This client is archived.')).toBeVisible();

	await page.goto('/clients');
	await expect(page.getByRole('row', { name: /Old Client/ })).toHaveCount(0);

	await page.getByRole('link', { name: 'Show archived clients' }).click();
	await expect(page.getByRole('row', { name: /Old Client/ })).toBeVisible();

	await page.goto(url);
	await page.getByRole('button', { name: 'Restore client' }).click();
	await expect(page.getByText('This client is archived.')).toHaveCount(0);

	await page.goto('/clients');
	await expect(page.getByRole('row', { name: /Old Client/ })).toBeVisible();
});

test('formula notes are kept per visit, newest first', async ({ page }) => {
	await acceptConfirmations(page);
	await createOwner(page, 'Formula Salon');

	await page.goto('/staff/new');
	await page.getByLabel('Name').fill('Sam Rivera');
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);

	await addClient(page, 'Jane', 'Doe');
	await expect(page.getByText('No visits recorded yet.')).toBeVisible();

	await page.getByLabel('Visit date').fill('2026-03-01');
	await page.getByRole('button', { name: 'Add note' }).click();
	await expect(page.getByText('Add a formula or visit notes.')).toBeVisible();

	await page.getByLabel('Visit date').fill('2026-03-01');
	await page.getByLabel('Staff member').selectOption({ label: 'Sam Rivera' });
	await page.getByLabel('Formula', { exact: true }).fill('7N + 20 vol, 35 min');
	await page.getByRole('button', { name: 'Add note' }).click();
	await expect(page.getByRole('listitem').filter({ hasText: '7N + 20 vol' })).toContainText(
		'Sam Rivera'
	);

	// After saving, the date returns to today, ready for the next note.
	const now = new Date();
	const today = [
		now.getFullYear(),
		String(now.getMonth() + 1).padStart(2, '0'),
		String(now.getDate()).padStart(2, '0')
	].join('-');
	await expect(page.getByLabel('Visit date')).toHaveValue(today);

	await page.getByLabel('Visit date').fill('2026-05-01');
	await page.getByLabel('Visit notes').fill('Went two shades lighter');
	await page.getByRole('button', { name: 'Add note' }).click();
	const history = page.getByRole('region', { name: 'Visit history' }).getByRole('listitem');
	await expect(history).toHaveCount(2);
	await expect(history.first()).toContainText('May 1, 2026');
	await expect(history.last()).toContainText('Mar 1, 2026');

	await page.getByRole('button', { name: 'Delete note from Mar 1, 2026' }).click();
	await expect(history).toHaveCount(1);
});

test('a formula note can be corrected', async ({ page }) => {
	await createOwner(page, 'Edit Note Salon');
	await page.goto('/staff/new');
	await page.getByLabel('Name').fill('Sam Rivera');
	await page.getByRole('button', { name: 'Create staff member' }).click();
	await expect(page).toHaveURL(/\/staff\/[0-9a-f-]{36}$/);

	await addClient(page, 'Jane', 'Doe');
	await page.getByLabel('Visit date').fill('2026-03-01');
	await page.getByLabel('Staff member').selectOption({ label: 'Sam Rivera' });
	await page.getByLabel('Formula', { exact: true }).fill('7N + 20 vol');
	await page.getByRole('button', { name: 'Add note' }).click();
	const history = page.getByRole('region', { name: 'Visit history' });
	await expect(history.getByRole('listitem')).toContainText('7N + 20 vol');

	await history.getByRole('link', { name: 'Edit note from Mar 1, 2026' }).click();
	const form = page.getByRole('form', { name: 'Edit note from Mar 1, 2026' });
	await expect(form.getByLabel('Formula', { exact: true })).toHaveValue('7N + 20 vol');
	await expect(form.getByLabel('Staff member')).toHaveValue(/[0-9a-f-]{36}/);

	// Clearing both fields is refused, and the form stays open with the error.
	await form.getByLabel('Formula', { exact: true }).fill('');
	await form.getByRole('button', { name: 'Save note' }).click();
	await expect(form.getByText('Add a formula or visit notes.')).toBeVisible();

	await form.getByLabel('Visit date').fill('2026-03-02');
	await form.getByLabel('Formula', { exact: true }).fill('6N + 20 vol');
	await form.getByLabel('Staff member').selectOption({ label: 'Not recorded' });
	await form.getByRole('button', { name: 'Save note' }).click();

	await expect(form).toHaveCount(0);
	const note = history.getByRole('listitem');
	await expect(note).toContainText('Mar 2, 2026');
	await expect(note).toContainText('6N + 20 vol');
	await expect(note).not.toContainText('Sam Rivera');

	// Cancel leaves the note as it was.
	await history.getByRole('link', { name: 'Edit note from Mar 2, 2026' }).click();
	await page
		.getByRole('form', { name: 'Edit note from Mar 2, 2026' })
		.getByLabel('Formula', { exact: true })
		.fill('Never saved');
	await page.getByRole('link', { name: 'Cancel', exact: true }).click();
	await expect(note).toContainText('6N + 20 vol');
});

test('a CSV is previewed, imported with a failure report, and re-import adds nothing', async ({
	page
}) => {
	await createOwner(page, 'Import Salon');
	await addClient(page, 'Existing', 'Person', '555 0199');

	await page.goto('/clients');
	await page.getByRole('link', { name: 'Import from CSV' }).click();

	const file = csv(
		[
			'First name,Last name,Mobile,E-mail,Allergies',
			'Jane,Doe,555 0100,jane@example.com,Peroxide',
			'Sam,Ng,,sam@example.com,',
			',NoFirstName,,,',
			'Bad,Email,,not-an-email,',
			'Existing,Person,5550199,,',
			'Jane,Doe,555 0100,jane@example.com,Peroxide'
		].join('\n')
	);

	await page.getByLabel('CSV file').setInputFiles(file);
	await page.getByRole('button', { name: 'Preview import' }).click();

	// Columns are matched automatically, and nothing has been saved yet.
	await expect(page.getByLabel('Phone')).toHaveValue('2');
	await expect(page.getByText('Ready to import: 2')).toBeVisible();
	await expect(page.getByText('Already exist, will be skipped: 2')).toBeVisible();
	await expect(page.getByText('Have problems, will be skipped: 2')).toBeVisible();
	await expect(page.getByRole('row', { name: /^4 / })).toContainText('required');
	await expect(page.getByRole('row', { name: /^5 / })).toContainText('valid email');

	await page.goto('/clients');
	await expect(page.getByText('1 client', { exact: true })).toBeVisible();
	await page.goto('/clients/import');

	await page.getByLabel('CSV file').setInputFiles(file);
	await page.getByRole('button', { name: 'Preview import' }).click();
	await page.getByRole('button', { name: 'Import 2 clients' }).click();
	await expect(page.getByText('Imported 2 clients.')).toBeVisible();
	await expect(page.getByText('Skipped 2 that already exist.')).toBeVisible();
	await expect(page.getByRole('row', { name: /^5 / })).toContainText('valid email');

	await page.getByRole('link', { name: 'View clients' }).click();
	await expect(page.getByText('3 clients')).toBeVisible();
	await page.getByRole('link', { name: 'View Jane Doe' }).click();
	await expect(page.getByRole('region', { name: 'Allergies and sensitivities' })).toContainText(
		'Peroxide'
	);

	await page.goto('/clients/import');
	await page.getByLabel('CSV file').setInputFiles(file);
	await page.getByRole('button', { name: 'Preview import' }).click();
	await expect(page.getByText('Ready to import: 0')).toBeVisible();
	await expect(page.getByText('There are no new clients to import')).toBeVisible();
	await expect(page.getByRole('button', { name: /^Import / })).toHaveCount(0);
});

test('columns can be matched by hand when headers are unfamiliar', async ({ page }) => {
	await createOwner(page, 'Mapping Salon');
	await page.goto('/clients/import');

	await page.getByLabel('CSV file').setInputFiles(csv('Who,Contact\nJane Doe,jane@example.com\n'));
	await page.getByRole('button', { name: 'Preview import' }).click();
	await expect(page.getByRole('alert')).toContainText("Choose a column for the client's name.");
	await expect(page.getByRole('button', { name: /^Import / })).toHaveCount(0);

	await page.getByLabel('Full name').selectOption({ label: 'Who' });
	await page.getByLabel('Email').selectOption({ label: 'Contact' });
	await page.getByRole('button', { name: 'Update preview' }).click();
	await expect(page.getByText('Ready to import: 1')).toBeVisible();

	await page.getByRole('button', { name: 'Import 1 client' }).click();
	await expect(page.getByText('Imported 1 client.')).toBeVisible();

	await page.goto('/clients');
	const row = page.getByRole('row', { name: /Jane Doe/ });
	await expect(row).toContainText('jane@example.com');
});

test('unusable files get a clear message', async ({ page }) => {
	await createOwner(page, 'Bad File Salon');
	await page.goto('/clients/import');

	await page.getByLabel('CSV file').setInputFiles(csv('First name,Email\n'));
	await page.getByRole('button', { name: 'Preview import' }).click();
	await expect(page.getByRole('alert')).toContainText('no client rows');

	await page
		.getByLabel('CSV file')
		.setInputFiles(csv('First name\n' + 'x'.repeat(3 * 1024 * 1024)));
	await page.getByRole('button', { name: 'Preview import' }).click();
	await expect(page.getByRole('alert')).toContainText('too large');
});

test('one company cannot reach another company’s client', async ({ page }) => {
	await createOwner(page, 'Client Owner');
	await addClient(page, 'Private', 'Client');
	const url = page.url();

	await signOut(page);
	await createOwner(page, 'Client Rival');
	const origin = new URL(page.url()).origin;

	expect((await page.goto(url))?.status()).toBe(404);
	expect((await page.goto(`${url}/edit`))?.status()).toBe(404);

	const note = await page.request.post(`${url}?/addNote`, {
		form: { visitDate: '2026-01-01', formula: 'Hacked' },
		headers: { origin, accept: 'application/json' }
	});
	expect(note.status()).toBe(400);

	const edit = await page.request.post(`${url}?/updateNote`, {
		form: { id: crypto.randomUUID(), visitDate: '2026-01-01', formula: 'Hacked' },
		headers: { origin, accept: 'application/json' }
	});
	expect(edit.status()).toBe(404);

	const archive = await page.request.post(`${url}?/setArchived`, {
		form: { archived: 'true' },
		headers: { origin, accept: 'application/json' }
	});
	expect(archive.status()).toBe(404);

	await page.goto('/clients');
	await expect(page.getByText('No clients yet.')).toBeVisible();
});

test('adding a client who may already exist asks first', async ({ page }) => {
	await createOwner(page, 'Duplicate Salon');
	await addClient(page, 'Jane', 'Doe', '555 0100');

	await page.goto('/clients/new');
	await page.getByLabel('First name').fill('Janet');
	await page.getByLabel('Phone').fill('(555) 0100');
	await page.getByRole('button', { name: 'Create client' }).click();

	const warning = page.getByRole('region', { name: 'This client may already exist' });
	await expect(warning).toBeVisible();
	await expect(warning.getByRole('link', { name: 'Jane Doe' })).toBeVisible();
	await expect(page.getByLabel('First name')).toHaveValue('Janet');

	await page.getByRole('button', { name: 'Add anyway' }).click();
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
	await expect(page.getByRole('heading', { name: 'Janet' })).toBeVisible();

	await page.goto('/clients');
	await expect(page.getByText('2 clients')).toBeVisible();
});

test('archiving asks first in the app’s own dialog, and backing out changes nothing', async ({
	page
}) => {
	await createOwner(page, 'Dialog Salon');
	await addClient(page, 'Jane', 'Doe');
	await page.waitForLoadState('networkidle');

	const dialog = page.getByRole('dialog', { name: 'Archive Jane Doe?' });
	const archive = page.getByRole('button', { name: 'Archive client' });

	// Focus starts on the safe choice.
	await archive.click();
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText('their history is kept');
	await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(dialog).toBeHidden();

	await archive.click();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(page.getByText('This client is archived.')).toHaveCount(0);

	await archive.click();
	await dialog.getByRole('button', { name: 'Archive client' }).click();
	await expect(page.getByText('This client is archived.')).toBeVisible();
});

test('quick search finds clients and pages from the keyboard', async ({ page }) => {
	await createOwner(page, 'Quick Search Salon');
	await addClient(page, 'Jane', 'Doe', '555 0100');
	await page.goto('/dashboard');
	await page.waitForLoadState('networkidle');

	const search = page.getByRole('dialog', { name: 'Search' });
	const box = search.getByRole('combobox', { name: 'Quick search' });

	await page.keyboard.press('ControlOrMeta+k');
	await expect(search).toBeVisible();
	await expect(box).toBeFocused();

	await box.fill('jane');
	await expect(search.getByRole('option', { name: /Jane Doe/ })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}$/);
	await expect(search).toBeHidden();

	// Pages are found by name, and arrow keys move between results.
	await page.getByRole('button', { name: 'Search', exact: true }).first().click();
	await box.fill('re');
	await expect(search.getByRole('option', { name: 'Reminders' })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await page.keyboard.press('ArrowDown');
	await expect(search.getByRole('option', { name: 'Reports' })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/reports');

	await page.keyboard.press('ControlOrMeta+k');
	await box.fill('nothing like this');
	await expect(search.getByText('No matches.')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(search).toBeHidden();
});

test('clients due back can be invited, and the list starts empty', async ({ page }) => {
	await createOwner(page, 'Due Back Salon');
	await page.goto('/clients');
	await page.getByRole('link', { name: 'Due back' }).click();
	await expect(page).toHaveURL('/clients/due-back');
	await expect(page.getByRole('heading', { name: 'Clients due back' })).toBeVisible();
	await expect(
		page.getByText('Everyone has visited recently or has something booked.')
	).toBeVisible();

	await page.getByLabel('Last visit more than').selectOption('26');
	await page.getByRole('button', { name: 'Show' }).click();
	await expect(page).toHaveURL('/clients/due-back?weeks=26');
	await expect(page.getByLabel('Last visit more than')).toHaveValue('26');

	// Anything else falls back to eight weeks.
	await page.goto('/clients/due-back?weeks=3');
	await expect(page.getByLabel('Last visit more than')).toHaveValue('8');
});

test('a long history starts with the latest notes, and the rest are a click away', async ({
	page
}) => {
	await createOwner(page, 'Long History Salon');
	await addClient(page, 'Jane', 'Doe');
	for (let day = 1; day <= 12; day++) {
		const date = `2026-03-${String(day).padStart(2, '0')}`;
		await page.getByLabel('Visit date').fill(date);
		await page.getByLabel('Formula', { exact: true }).fill(`Formula ${day}`);
		await page.getByRole('button', { name: 'Add note' }).click();
		await expect(page.getByText(`Formula ${day}`, { exact: true })).toBeVisible();
	}
	await page.reload();

	const notes = page.getByRole('region', { name: 'Visit history' }).getByRole('listitem');
	await expect(notes).toHaveCount(10);
	await expect(notes.first()).toContainText('Formula 12');
	await expect(page.getByText('Formula 1', { exact: true })).toHaveCount(0);

	await page.getByRole('button', { name: 'Show all 12 notes' }).click();
	await expect(notes).toHaveCount(12);
	await expect(notes.nth(10)).toBeFocused();
	await expect(page.getByRole('button', { name: 'Show all 12 notes' })).toHaveCount(0);

	// Editing an older note keeps it in view after the page reloads.
	await page.getByRole('link', { name: 'Edit note from Mar 1, 2026' }).click();
	const form = page.getByRole('form', { name: 'Edit note from Mar 1, 2026' });
	await form.getByLabel('Formula', { exact: true }).fill('Formula one, corrected');
	await form.getByRole('button', { name: 'Save note' }).click();
	await expect(page.getByText('Formula one, corrected')).toBeVisible();
});
