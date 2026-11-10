import Papa from 'papaparse';
import type { ClientInput } from '#lib/server/clients.ts';
import { clientSchema, fieldErrors } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';

export const MAX_CSV_MB = 2;
export const MAX_CSV_ROWS = 20_000;

export const IMPORT_FIELDS = [
	'fullName',
	'firstName',
	'lastName',
	'email',
	'phone',
	'preferences',
	'allergies'
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

/** Each field's column index, or null when no column supplies it. */
export type ColumnMapping = Record<ImportField, number | null>;

export type ImportFailure = { row: number; problem: string };

export type ParsedImport = {
	headers: string[];
	mapping: ColumnMapping;
	valid: ClientInput[];
	failures: ImportFailure[];
};

export type ImportError = { error: string };

const HEADER_ALIASES: Record<ImportField, string[]> = {
	fullName: ['name', 'full name', 'fullname', 'client', 'client name', 'customer', 'customer name'],
	firstName: ['first name', 'firstname', 'first', 'given name', 'forename', 'fname'],
	lastName: ['last name', 'lastname', 'last', 'surname', 'family name', 'lname'],
	email: ['email', 'e mail', 'email address', 'mail'],
	phone: [
		'phone',
		'phone number',
		'mobile',
		'mobile number',
		'cell',
		'cell phone',
		'telephone',
		'tel'
	],
	preferences: ['preferences', 'preference', 'notes', 'note', 'comments'],
	allergies: ['allergies', 'allergy', 'sensitivities', 'allergies and sensitivities']
};

const normalizeHeader = (header: string) =>
	header
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();

/** Decodes uploads from any common spreadsheet export: UTF-8, UTF-16 or Windows-1252. */
export function decodeCsv(bytes: Uint8Array): string {
	if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
	if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);

	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('windows-1252').decode(bytes);
	}
}

/**
 * Undoes the apostrophe that exports put before a value starting with =, +, - or @, which stops
 * spreadsheets running it as a formula. Spreadsheets hide that apostrophe, so it isn't data.
 */
function unprotect(value: string): string {
	return /^'[=+\-@]/.test(value) ? value.slice(1) : value;
}

export function detectMapping(headers: string[]): ColumnMapping {
	const normalized = headers.map(normalizeHeader);
	const mapping = {} as ColumnMapping;

	for (const field of IMPORT_FIELDS) {
		const index = normalized.findIndex((header) => HEADER_ALIASES[field].includes(header));
		mapping[field] = index === -1 ? null : index;
	}

	// Separate name columns are more reliable than splitting a full name.
	if (mapping.firstName !== null) mapping.fullName = null;
	return mapping;
}

/** Splits `Jane Doe` and `Doe, Jane`. The last word is the last name, so `Mary Jo Lee` works. */
export function splitFullName(fullName: string): { firstName: string; lastName: string } {
	const trimmed = fullName.trim().replace(/\s+/g, ' ');

	const comma = trimmed.indexOf(',');
	if (comma !== -1) {
		return { firstName: trimmed.slice(comma + 1).trim(), lastName: trimmed.slice(0, comma).trim() };
	}

	const space = trimmed.lastIndexOf(' ');
	if (space === -1) return { firstName: trimmed, lastName: '' };
	return { firstName: trimmed.slice(0, space), lastName: trimmed.slice(space + 1) };
}

/**
 * Parses a CSV file into validated clients. The first row must be headers. Pass `mapping` to
 * use the owner's column choices; otherwise columns are matched by their header names.
 */
export function parseClientCsv(text: string, mapping?: ColumnMapping): ParsedImport | ImportError {
	// NUL characters mean this is a binary file, such as an .xlsx with the wrong name.
	if (text.includes('\0')) return { error: m.import_error_unreadable() };

	// Blank lines confuse delimiter detection, but must stay in the real parse so that
	// reported row numbers match the spreadsheet.
	const { delimiter } = Papa.parse<string[]>(text, { preview: 20, skipEmptyLines: true }).meta;
	const parsed = Papa.parse<string[]>(text, { delimiter, skipEmptyLines: false });
	if (parsed.errors.some((issue) => issue.type === 'Quotes')) {
		return { error: m.import_error_unreadable() };
	}

	const [headerRow, ...rows] = parsed.data;
	const headers = (headerRow ?? []).map((header) => header.trim());
	if (headers.every((header) => header === '')) return { error: m.import_error_unreadable() };

	const columns = mapping ?? detectMapping(headers);
	const failures: ImportFailure[] = [];
	const valid: ClientInput[] = [];

	const cell = (row: string[], field: ImportField) => {
		const index = columns[field];
		return index === null ? '' : unprotect(row[index] ?? '');
	};

	let dataRows = 0;
	for (const [index, row] of rows.entries()) {
		if (row.every((value) => value.trim() === '')) continue;
		dataRows += 1;

		const fullName = cell(row, 'fullName');
		const names = fullName
			? splitFullName(fullName)
			: { firstName: cell(row, 'firstName'), lastName: cell(row, 'lastName') };

		const result = clientSchema.safeParse({
			...names,
			email: cell(row, 'email'),
			phone: cell(row, 'phone'),
			preferences: cell(row, 'preferences'),
			allergies: cell(row, 'allergies')
		});

		if (result.success) {
			valid.push(result.data);
		} else {
			// Row numbers match the spreadsheet, where the header is row 1.
			failures.push({
				row: index + 2,
				problem: Object.values(fieldErrors(result.error)).join(' ')
			});
		}
	}

	if (dataRows === 0) return { error: m.import_error_empty() };
	if (dataRows > MAX_CSV_ROWS) {
		return { error: m.import_error_too_many_rows({ limit: MAX_CSV_ROWS }) };
	}

	return { headers, mapping: columns, valid, failures };
}

/** Reads column choices from the form. Returns undefined when none were submitted. */
export function readMapping(data: FormData, columnCount?: number): ColumnMapping | undefined {
	if (!data.has('map_submitted')) return undefined;

	const mapping = {} as ColumnMapping;
	for (const field of IMPORT_FIELDS) {
		const value = data.get(`map_${field}`);
		const index = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null;
		mapping[field] =
			index !== null && (columnCount === undefined || index < columnCount) ? index : null;
	}
	return mapping;
}

export function hasNameColumn(mapping: ColumnMapping): boolean {
	return mapping.fullName !== null || mapping.firstName !== null;
}
