import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCompany } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { client, company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { describeError } from '#lib/server/errors.ts';
import { createStaff } from '#lib/server/staff.ts';
import {
	CLIENTS_PER_PAGE,
	createClient,
	addFormulaNote,
	duplicateKeys,
	findPossibleDuplicates,
	importClients,
	listClients,
	listFormulaNotes,
	previewClientImport,
	setClientArchived,
	splitDuplicates,
	updateFormulaNote,
	type ClientInput
} from './clients';

const person = (input: Partial<ClientInput> & { firstName: string }): ClientInput => ({
	lastName: '',
	email: '',
	phone: '',
	preferences: '',
	allergies: '',
	...input
});

const userIds: string[] = [];
const companyIds: string[] = [];

async function createTestCompany() {
	const id = randomUUID();
	await db.insert(user).values({ id, name: 'Owner', email: `${id}@example.test` });
	userIds.push(id);
	const companyId = await createCompany(id, {
		name: 'Salon',
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Main',
		timeZone: 'UTC'
	});
	companyIds.push(companyId);
	return companyId;
}

afterAll(async () => {
	for (const id of companyIds) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, userIds));
});

describe('duplicateKeys and splitDuplicates', () => {
	const jane = person({ firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com' });

	it('matches the same person whatever the case, spacing or phone format', () => {
		const existing = duplicateKeys(
			person({ firstName: 'JANE', lastName: ' doe ', phone: '+1 (555) 010-0100' })
		);
		const { fresh, duplicates } = splitDuplicates(
			[person({ firstName: 'jane', lastName: 'Doe', phone: '15550100100' })],
			existing
		);

		expect(fresh).toEqual([]);
		expect(duplicates).toBe(1);
	});

	it('keeps family members who share an email or phone', () => {
		const child = person({ firstName: 'Sam', lastName: 'Doe', email: 'jane@example.com' });

		expect(splitDuplicates([jane, child], []).fresh).toHaveLength(2);
	});

	it('removes duplicates within the same file', () => {
		const { fresh, duplicates } = splitDuplicates([jane, { ...jane }], []);

		expect(fresh).toHaveLength(1);
		expect(duplicates).toBe(1);
	});

	it('matches people with no contact details by name only', () => {
		const noContact = person({ firstName: 'Cher' });

		expect(splitDuplicates([noContact, { ...noContact }], []).duplicates).toBe(1);
		expect(
			splitDuplicates([noContact, person({ firstName: 'Cher', email: 'a@b.co' })], []).fresh
		).toHaveLength(2);
	});
});

describe('importClients', () => {
	it('adds new clients, and adds nothing when the same file is imported again', async () => {
		const companyId = await createTestCompany();
		const rows = [
			person({ firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com' }),
			person({ firstName: 'Sam', phone: '555 0100' })
		];

		const before = await previewClientImport(companyId, rows);
		expect(before.fresh).toHaveLength(2);
		expect((await listClients(companyId)).total).toBe(0);

		expect(await importClients(companyId, rows)).toEqual({ imported: 2, duplicates: 0 });
		expect(await importClients(companyId, rows)).toEqual({ imported: 0, duplicates: 2 });
		expect((await listClients(companyId)).total).toBe(2);
	});

	it('treats archived clients as existing', async () => {
		const companyId = await createTestCompany();
		const jane = person({ firstName: 'Jane', email: 'jane@example.com' });
		const id = await createClient(companyId, jane);
		await setClientArchived(companyId, id, true);

		expect(await importClients(companyId, [jane])).toEqual({ imported: 0, duplicates: 1 });
	});

	it('does not treat another company’s clients as duplicates', async () => {
		const first = await createTestCompany();
		const second = await createTestCompany();
		const jane = person({ firstName: 'Jane', email: 'jane@example.com' });
		await importClients(first, [jane]);

		expect(await importClients(second, [jane])).toEqual({ imported: 1, duplicates: 0 });
	});

	it('handles imports larger than one insert batch', async () => {
		const companyId = await createTestCompany();
		const rows = Array.from({ length: 1201 }, (_, i) => person({ firstName: `Client${i}` }));

		expect((await importClients(companyId, rows)).imported).toBe(1201);
		expect((await listClients(companyId)).total).toBe(1201);
	});
});

describe('findPossibleDuplicates', () => {
	let companyId: string;
	let deletedId: string;

	const matches = async (input: Partial<ClientInput> & { firstName: string }) =>
		(await findPossibleDuplicates(companyId, person(input))).map((row) => row.firstName);

	beforeAll(async () => {
		companyId = await createTestCompany();
		await importClients(companyId, [
			person({ firstName: 'José', lastName: 'Ávila' }),
			person({ firstName: 'Sam', lastName: 'Ng', email: 'sam@example.com' }),
			person({ firstName: 'Ana', lastName: 'Lee', phone: '+1 (555) 010-0100' }),
			person({ firstName: 'Kim', phone: '12' })
		]);
		deletedId = await createClient(companyId, person({ firstName: 'Gone', lastName: 'Person' }));
		await withTenant(companyId, (tx) =>
			tx.update(client).set({ deletedAt: new Date() }).where(eq(client.id, deletedId))
		);
	});

	it('matches the same name, ignoring case, accents and spacing', async () => {
		expect(await matches({ firstName: ' jose ', lastName: 'AVILA' })).toEqual(['José']);
	});

	it('matches the same email or phone digits under a different name', async () => {
		expect(await matches({ firstName: 'Samuel', email: 'SAM@example.com' })).toEqual(['Sam']);
		expect(await matches({ firstName: 'Bo', phone: '15550100100' })).toEqual(['Ana']);
	});

	it('ignores very short phone numbers and deleted clients', async () => {
		expect(await matches({ firstName: 'Lou', phone: '12' })).toEqual([]);
		expect(await matches({ firstName: 'Gone', lastName: 'Person' })).toEqual([]);
	});

	it('only looks at the same company', async () => {
		const other = await createTestCompany();
		expect(
			await findPossibleDuplicates(other, person({ firstName: 'Sam', lastName: 'Ng' }))
		).toEqual([]);
	});
});

describe('updateFormulaNote', () => {
	it('changes every field, and can remove the stylist', async () => {
		const companyId = await createTestCompany();
		const staffId = await createStaff(companyId, { name: 'Sam', title: '', email: '', phone: '' });
		const clientId = await createClient(companyId, person({ firstName: 'Jane' }));
		await addFormulaNote(companyId, clientId, {
			visitDate: '2026-01-01',
			staffId,
			formula: '7N',
			notes: ''
		});
		const [note] = await listFormulaNotes(companyId, clientId);

		const changed = { visitDate: '2026-01-02', staffId: '', formula: '6N', notes: 'Toned' };
		expect(await updateFormulaNote(companyId, clientId, note!.id, changed)).toBe(true);

		expect(await listFormulaNotes(companyId, clientId)).toMatchObject([
			{ id: note!.id, visitDate: '2026-01-02', staffId: null, formula: '6N', notes: 'Toned' }
		]);
	});

	it('refuses a note that belongs to another client', async () => {
		const companyId = await createTestCompany();
		const jane = await createClient(companyId, person({ firstName: 'Jane' }));
		const sam = await createClient(companyId, person({ firstName: 'Sam' }));
		const input = { visitDate: '2026-01-01', staffId: '', formula: '7N', notes: '' };
		await addFormulaNote(companyId, jane, input);
		const [note] = await listFormulaNotes(companyId, jane);

		expect(await updateFormulaNote(companyId, sam, note!.id, { ...input, formula: 'X' })).toBe(
			false
		);
		expect((await listFormulaNotes(companyId, jane))[0]?.formula).toBe('7N');
	});
});

describe('listClients', () => {
	let companyId: string;
	let archivedId: string;

	const names = async (query: string) =>
		(await listClients(companyId, { query })).rows.map((row) => row.firstName);

	beforeAll(async () => {
		companyId = await createTestCompany();
		await importClients(companyId, [
			person({
				firstName: 'Jane',
				lastName: 'Doe',
				email: 'jane@example.com',
				phone: '+1 (555) 010-0100'
			}),
			person({ firstName: 'Sam', lastName: 'Ng', email: 'sam@test.example' }),
			person({ firstName: 'Ana', lastName: 'Ávila' }),
			person({ firstName: '100%', lastName: 'Real' }),
			person({ firstName: 'under_score' })
		]);
		archivedId = await createClient(companyId, person({ firstName: 'Old', lastName: 'Client' }));
		await setClientArchived(companyId, archivedId, true);
	});

	it('sorts alphabetically by last name, or first name for those without one, ignoring accents', async () => {
		const { rows } = await listClients(companyId);

		expect(rows.map((row) => row.firstName)).toEqual(['Ana', 'Jane', 'Sam', '100%', 'under_score']);
	});

	it.each([
		['first name', 'jane', ['Jane']],
		['last name', 'NG', ['Sam']],
		['full name', 'jane doe', ['Jane']],
		['reversed name', 'doe jane', ['Jane']],
		['extra spaces', '  jane   doe ', ['Jane']],
		['email', 'test.example', ['Sam']],
		['phone digits', '5550100', ['Jane']],
		['phone with formatting', '(555) 010', ['Jane']],
		['no match', 'nobody', []]
	])('finds by %s', async (_label, query, expected) => {
		expect(await names(query)).toEqual(expected);
	});

	it('ignores accents in names, in both directions', async () => {
		expect(await names('avila')).toEqual(['Ana']);
		expect(await names('Ávila')).toEqual(['Ana']);
		expect(await names('jáne')).toEqual(['Jane']);
	});

	it('treats search wildcards as ordinary characters', async () => {
		expect(await names('100%')).toEqual(['100%']);
		expect(await names('%')).toEqual(['100%']);
		expect(await names('under_')).toEqual(['under_score']);
		expect(await names('_')).toEqual(['under_score']);
	});

	it('separates archived clients from active ones', async () => {
		expect(await names('old')).toEqual([]);

		const archived = await listClients(companyId, { archived: true });
		expect(archived.rows.map((row) => row.id)).toEqual([archivedId]);

		await setClientArchived(companyId, archivedId, false);
		expect(await names('old')).toEqual(['Old']);
		await setClientArchived(companyId, archivedId, true);
	});

	it('pages through large lists without repeats', async () => {
		const large = await createTestCompany();
		const total = CLIENTS_PER_PAGE + 5;
		await importClients(
			large,
			Array.from({ length: total }, () => 0).map((_, i) => person({ firstName: `C${i}` }))
		);

		const first = await listClients(large, { page: 1 });
		const second = await listClients(large, { page: 2 });

		expect(first.pageCount).toBe(2);
		expect(first.rows).toHaveLength(CLIENTS_PER_PAGE);
		expect(second.rows).toHaveLength(5);
		const ids = [...first.rows, ...second.rows].map((row) => row.id);
		expect(new Set(ids).size).toBe(total);
	});
});

describe('describeError', () => {
	it('never includes client details from a failed query', async () => {
		const companyId = await createTestCompany();
		const secret = 'allergic-to-peroxide';

		const error = await withTenant(companyId, (tx) =>
			tx.insert(client).values({ companyId, firstName: secret, id: 'not-a-uuid' as string })
		).catch((caught: unknown) => caught);

		// The raw message really does contain it, which is why this function exists.
		expect((error as Error).message).toContain(secret);
		expect(describeError(error)).not.toContain(secret);
		expect(describeError(error)).toContain('22P02');
	});

	it('copes with values that are not errors', () => {
		expect(describeError('oops')).toBe('Unknown error');
		expect(describeError(new TypeError('secret'))).toBe('TypeError');
	});
});
