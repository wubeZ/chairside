import { and, count, desc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { client, company, formulaNote, staff } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';

export type ClientInput = {
	firstName: string;
	lastName: string;
	email: string;
	phone: string;
	preferences: string;
	allergies: string;
};

export type FormulaNoteInput = {
	visitDate: string;
	staffId: string;
	formula: string;
	notes: string;
};

export const CLIENTS_PER_PAGE = 50;

function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, '\\$&');
}

/**
 * Matches name in either order, ignoring accents, or email, or phone. Phones compare by digits,
 * ignoring format.
 */
function searchCondition(query: string): SQL | undefined {
	const pattern = `%${escapeLike(query.trim().replace(/\s+/g, ' '))}%`;
	const accentless = sql`unaccent(${pattern})`;
	const conditions: (SQL | undefined)[] = [
		ilike(sql`unaccent(${client.firstName} || ' ' || ${client.lastName})`, accentless),
		ilike(sql`unaccent(${client.lastName} || ' ' || ${client.firstName})`, accentless),
		ilike(client.email, pattern)
	];

	if (/^[\d\s()+.-]+$/.test(query)) {
		const digits = query.replace(/\D/g, '');
		if (digits) {
			conditions.push(sql`regexp_replace(${client.phone}, '\\D', '', 'g') like ${`%${digits}%`}`);
		}
	}

	return or(...conditions);
}

export async function listClients(
	companyId: string,
	options: { query?: string; page?: number; archived?: boolean } = {}
) {
	const page = Math.max(options.page ?? 1, 1);
	const query = options.query?.trim() ?? '';
	const where = and(
		isNull(client.deletedAt),
		options.archived ? isNotNull(client.archivedAt) : isNull(client.archivedAt),
		query ? searchCondition(query) : undefined
	);

	return withTenant(companyId, async (tx) => {
		const [total] = await tx.select({ value: count() }).from(client).where(where);
		const rows = await tx
			.select()
			.from(client)
			.where(where)
			.orderBy(
				sql`lower(coalesce(nullif(${client.lastName}, ''), ${client.firstName}))`,
				sql`lower(${client.firstName})`,
				client.id
			)
			.limit(CLIENTS_PER_PAGE)
			.offset((page - 1) * CLIENTS_PER_PAGE);

		return {
			rows,
			total: total?.value ?? 0,
			page,
			pageCount: Math.max(Math.ceil((total?.value ?? 0) / CLIENTS_PER_PAGE), 1)
		};
	});
}

export async function getClient(companyId: string, clientId: string) {
	return withTenant(companyId, async (tx) => {
		const [row] = await tx
			.select()
			.from(client)
			.where(and(eq(client.id, clientId), isNull(client.deletedAt)));
		return row ?? null;
	});
}

/** Returns the new client's ID. */
export async function createClient(companyId: string, input: ClientInput): Promise<string> {
	return withTenant(companyId, async (tx) => {
		const [row] = await tx
			.insert(client)
			.values({ companyId, ...input })
			.returning({ id: client.id });
		return (row as { id: string }).id;
	});
}

export async function updateClient(
	companyId: string,
	clientId: string,
	input: ClientInput
): Promise<boolean> {
	const rows = await withTenant(companyId, (tx) =>
		tx
			.update(client)
			.set(input)
			.where(and(eq(client.id, clientId), isNull(client.deletedAt)))
			.returning({ id: client.id })
	);
	return rows.length > 0;
}

export async function setClientArchived(
	companyId: string,
	clientId: string,
	archived: boolean
): Promise<boolean> {
	const rows = await withTenant(companyId, (tx) =>
		tx
			.update(client)
			.set({ archivedAt: archived ? new Date() : null })
			.where(and(eq(client.id, clientId), isNull(client.deletedAt)))
			.returning({ id: client.id })
	);
	return rows.length > 0;
}

export async function listFormulaNotes(companyId: string, clientId: string) {
	return withTenant(companyId, (tx) =>
		tx
			.select({
				id: formulaNote.id,
				visitDate: formulaNote.visitDate,
				formula: formulaNote.formula,
				notes: formulaNote.notes,
				staffId: formulaNote.staffId,
				staffName: staff.name
			})
			.from(formulaNote)
			.leftJoin(staff, eq(staff.id, formulaNote.staffId))
			.where(eq(formulaNote.clientId, clientId))
			.orderBy(desc(formulaNote.visitDate), desc(formulaNote.createdAt))
	);
}

/** Returns false if the client or stylist isn't this company's. */
export async function addFormulaNote(
	companyId: string,
	clientId: string,
	input: FormulaNoteInput
): Promise<boolean> {
	const staffId = input.staffId || null;

	return withTenant(companyId, async (tx) => {
		const [person] = await tx
			.select({ id: client.id })
			.from(client)
			.where(and(eq(client.id, clientId), isNull(client.deletedAt)));
		if (!person) return false;

		if (staffId) {
			const [stylist] = await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, staffId));
			if (!stylist) return false;
		}

		await tx.insert(formulaNote).values({ companyId, clientId, ...input, staffId });
		return true;
	});
}

/** Returns false if the note, client or stylist isn't this company's. */
export async function updateFormulaNote(
	companyId: string,
	clientId: string,
	noteId: string,
	input: FormulaNoteInput
): Promise<boolean> {
	const staffId = input.staffId || null;

	return withTenant(companyId, async (tx) => {
		const [person] = await tx
			.select({ id: client.id })
			.from(client)
			.where(and(eq(client.id, clientId), isNull(client.deletedAt)));
		if (!person) return false;

		if (staffId) {
			const [stylist] = await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, staffId));
			if (!stylist) return false;
		}

		const rows = await tx
			.update(formulaNote)
			.set({ ...input, staffId })
			.where(and(eq(formulaNote.id, noteId), eq(formulaNote.clientId, clientId)))
			.returning({ id: formulaNote.id });
		return rows.length > 0;
	});
}

export async function deleteFormulaNote(companyId: string, clientId: string, noteId: string) {
	await withTenant(companyId, (tx) =>
		tx
			.delete(formulaNote)
			.where(and(eq(formulaNote.id, noteId), eq(formulaNote.clientId, clientId)))
	);
}

const collapse = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Identity keys for spotting duplicates during import. A shared email or phone alone isn't a
 * match, because families often share them, so each key also includes the name. Someone with
 * no contact details can only be matched by name.
 */
export function duplicateKeys(person: {
	firstName: string;
	lastName: string;
	email: string;
	phone: string;
}): string[] {
	const name = collapse(`${person.firstName} ${person.lastName}`);
	const email = collapse(person.email);
	const phone = person.phone.replace(/\D/g, '');

	const keys: string[] = [];
	if (email) keys.push(`email:${name}:${email}`);
	if (phone) keys.push(`phone:${name}:${phone}`);
	if (keys.length === 0) keys.push(`name:${name}`);
	return keys;
}

/** Separates new clients from ones matching `existing` or an earlier row in the same list. */
export function splitDuplicates<T extends ClientInput>(rows: T[], existing: Iterable<string>) {
	const seen = new Set(existing);
	const fresh: T[] = [];
	let duplicates = 0;

	for (const row of rows) {
		const keys = duplicateKeys(row);
		if (keys.some((key) => seen.has(key))) {
			duplicates += 1;
		} else {
			fresh.push(row);
		}
		for (const key of keys) seen.add(key);
	}

	return { fresh, duplicates };
}

async function existingKeys(companyId: string): Promise<string[]> {
	return withTenant(companyId, async (tx) => {
		const rows = await tx
			.select({
				firstName: client.firstName,
				lastName: client.lastName,
				email: client.email,
				phone: client.phone
			})
			.from(client)
			.where(isNull(client.deletedAt));
		return rows.flatMap(duplicateKeys);
	});
}

/** Counts what an import would do, without saving anything. */
export async function previewClientImport(companyId: string, rows: ClientInput[]) {
	return splitDuplicates(rows, await existingKeys(companyId));
}

/** Saves all new clients, or none if anything fails. Repeating an import adds nothing. */
export async function importClients(companyId: string, rows: ClientInput[]) {
	return withTenant(companyId, async (tx) => {
		// Serialize imports per company, so a double submit can't slip past duplicate detection.
		await tx.select({ id: company.id }).from(company).for('update');

		const existing = await tx
			.select({
				firstName: client.firstName,
				lastName: client.lastName,
				email: client.email,
				phone: client.phone
			})
			.from(client)
			.where(isNull(client.deletedAt));
		const { fresh, duplicates } = splitDuplicates(rows, existing.flatMap(duplicateKeys));

		for (let start = 0; start < fresh.length; start += 500) {
			const batch = fresh.slice(start, start + 500).map((row) => ({ companyId, ...row }));
			await tx.insert(client).values(batch);
		}

		return { imported: fresh.length, duplicates };
	});
}

/** Every client who hasn't been deleted, archived or not, for a full export. */
export async function listAllClients(companyId: string) {
	return withTenant(companyId, (tx) =>
		tx
			.select()
			.from(client)
			.where(isNull(client.deletedAt))
			.orderBy(
				sql`lower(coalesce(nullif(${client.lastName}, ''), ${client.firstName}))`,
				sql`lower(${client.firstName})`,
				client.id
			)
	);
}

const MIN_PHONE_DIGITS = 6;

/**
 * Clients who may be the person about to be added: the same name, ignoring case, accents and
 * spacing, or the same email, or the same phone digits. It's only a warning, so a shared family
 * phone also counts. Deleted clients don't count; archived ones do.
 */
export async function findPossibleDuplicates(companyId: string, input: ClientInput) {
	const name = input.firstName.trim() + ' ' + input.lastName.trim();
	const email = input.email.trim().toLowerCase();
	const phone = input.phone.replace(/\D/g, '');
	const fullName = sql`${client.firstName} || ' ' || ${client.lastName}`;
	const normalize = (value: SQL) =>
		sql`lower(unaccent(regexp_replace(trim(${value}), '\\s+', ' ', 'g')))`;

	return withTenant(companyId, (tx) =>
		tx
			.select({
				id: client.id,
				firstName: client.firstName,
				lastName: client.lastName,
				email: client.email,
				phone: client.phone,
				archivedAt: client.archivedAt
			})
			.from(client)
			.where(
				and(
					isNull(client.deletedAt),
					or(
						sql`${normalize(fullName)} = ${normalize(sql`${name}`)}`,
						email ? eq(sql`lower(${client.email})`, email) : undefined,
						phone.length >= MIN_PHONE_DIGITS
							? sql`regexp_replace(${client.phone}, '\\D', '', 'g') = ${phone}`
							: undefined
					)
				)
			)
			.orderBy(client.createdAt)
			.limit(5)
	);
}
