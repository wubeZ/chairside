import { describe, expect, it } from 'vitest';
import {
	decodeCsv,
	detectMapping,
	MAX_CSV_ROWS,
	parseClientCsv,
	readMapping,
	splitFullName,
	type ColumnMapping,
	type ParsedImport
} from './client-import';

function parseOk(text: string, mapping?: ColumnMapping): ParsedImport {
	const result = parseClientCsv(text, mapping);
	if ('error' in result) throw new Error(result.error);
	return result;
}

describe('detectMapping', () => {
	it('recognises common header names, whatever the case or punctuation', () => {
		const mapping = detectMapping([
			'First Name',
			'SURNAME',
			'E-mail',
			'Mobile',
			'Allergies',
			'Notes'
		]);

		expect(mapping).toEqual({
			fullName: null,
			firstName: 0,
			lastName: 1,
			email: 2,
			phone: 3,
			allergies: 4,
			preferences: 5
		});
	});

	it('uses a full name column only when there is no first name column', () => {
		expect(detectMapping(['Name', 'Email']).fullName).toBe(0);
		expect(detectMapping(['Name', 'First name']).fullName).toBeNull();
	});

	it('leaves unknown columns unmapped', () => {
		expect(detectMapping(['Colour', 'Shoe size']).firstName).toBeNull();
	});
});

describe('splitFullName', () => {
	it.each([
		['Jane Doe', 'Jane', 'Doe'],
		['Doe, Jane', 'Jane', 'Doe'],
		['Mary Jo Lee', 'Mary Jo', 'Lee'],
		['Cher', 'Cher', ''],
		['  Jane   Doe  ', 'Jane', 'Doe']
	])('splits %j', (input, firstName, lastName) => {
		expect(splitFullName(input)).toEqual({ firstName, lastName });
	});
});

describe('decodeCsv', () => {
	it('reads UTF-8, including accented names', () => {
		expect(decodeCsv(new TextEncoder().encode('José'))).toBe('José');
	});

	it('falls back to Windows-1252 for older spreadsheet exports', () => {
		expect(decodeCsv(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9]))).toBe('José');
	});

	it('reads UTF-16 with a byte order mark', () => {
		const bytes = new Uint8Array([0xff, 0xfe, 0x48, 0x00, 0x69, 0x00]);

		expect(decodeCsv(bytes)).toBe('Hi');
	});
});

describe('parseClientCsv', () => {
	it('parses valid rows and normalizes values', () => {
		const { valid, failures } = parseOk(
			'First name,Last name,Email,Phone\nJane,Doe,  JANE@Example.com ,555 0100\n'
		);

		expect(failures).toEqual([]);
		expect(valid).toEqual([
			{
				firstName: 'Jane',
				lastName: 'Doe',
				email: 'jane@example.com',
				phone: '555 0100',
				preferences: '',
				allergies: '',
				// Imported clients get reminder emails, as new clients do.
				emailReminders: true
			}
		]);
	});

	it('handles quoted commas and line breaks, semicolons and a byte order mark', () => {
		const quoted = parseOk('Name,Notes\n"Doe, Jane","Likes\ntea, no sugar"\n');
		expect(quoted.valid[0]).toMatchObject({
			firstName: 'Jane',
			lastName: 'Doe',
			preferences: 'Likes\ntea, no sugar'
		});

		expect(parseOk('First name;Email\nJane;jane@example.com\n').valid[0]).toMatchObject({
			firstName: 'Jane',
			email: 'jane@example.com'
		});

		expect(parseOk('﻿First name\nJane\n').mapping.firstName).toBe(0);
	});

	it('reports bad rows with spreadsheet row numbers, keeping the good ones', () => {
		const { valid, failures } = parseOk(
			'First name,Email\nJane,jane@example.com\n,missing@example.com\n\nSam,not-an-email\nAlex,\n'
		);

		expect(valid.map((row) => row.firstName)).toEqual(['Jane', 'Alex']);
		expect(failures).toEqual([
			{ row: 3, problem: 'This field is required.' },
			{ row: 5, problem: 'Enter a valid email address.' }
		]);
	});

	it('ignores blank rows and ragged columns', () => {
		const { valid, failures } = parseOk('First name,Email\nJane\n,\n\nSam,sam@example.com,extra\n');

		expect(failures).toEqual([]);
		expect(valid.map((row) => row.firstName)).toEqual(['Jane', 'Sam']);
	});

	it('uses the columns the owner chose over the detected ones', () => {
		const mapping: ColumnMapping = {
			fullName: null,
			firstName: 1,
			lastName: null,
			email: null,
			phone: null,
			preferences: null,
			allergies: null
		};

		const { valid } = parseOk('First name,Nickname\nJane,JJ\n', mapping);

		expect(valid[0]?.firstName).toBe('JJ');
	});

	it.each([
		['an empty file', ''],
		['headers with no rows', 'First name,Email\n'],
		['only blank rows', 'First name,Email\n,\n\n']
	])('rejects %s', (_name, text) => {
		expect(parseClientCsv(text)).toHaveProperty('error');
	});

	it('rejects binary files, such as a spreadsheet that was not saved as CSV', () => {
		const zip = decodeCsv(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x0a, 0x00]));

		expect(parseClientCsv(zip)).toHaveProperty('error');
	});

	it('rejects files over the row limit', () => {
		const rows = Array.from({ length: MAX_CSV_ROWS + 1 }, (_, i) => `Client${i}`).join('\n');

		expect(parseClientCsv(`First name\n${rows}\n`)).toHaveProperty('error');
	});
});

describe('readMapping', () => {
	it('returns undefined until the owner has seen the column choices', () => {
		expect(readMapping(new FormData())).toBeUndefined();
	});

	it('reads choices, treating blank and invalid values as unused', () => {
		const data = new FormData();
		data.set('map_submitted', '1');
		data.set('map_firstName', '2');
		data.set('map_email', '');
		data.set('map_phone', '-1');

		expect(readMapping(data)).toMatchObject({ firstName: 2, email: null, phone: null });
	});
});

describe('formula protection', () => {
	it('removes the apostrophe exports add before a formula character, and nothing else', () => {
		const { valid } = parseOk("First name,Last name\n'=Formula,O'Brien\n'Quoted,'+44 number\n");

		expect(valid.map((row) => [row.firstName, row.lastName])).toEqual([
			['=Formula', "O'Brien"],
			["'Quoted", '+44 number']
		]);
	});
});

describe('round trip', () => {
	it('reads the client export’s columns straight back in', () => {
		const exported =
			'\ufeff"First name","Last name","Email","Phone","Allergies","Preferences","Archived","Added"\r\n' +
			'"Jane","Doe","jane@example.com","555 0100","Peroxide","Mornings","No","2026-01-01"\r\n';

		const { mapping, valid } = parseOk(exported);

		expect(mapping).toMatchObject({
			firstName: 0,
			lastName: 1,
			email: 2,
			phone: 3,
			allergies: 4,
			preferences: 5
		});
		expect(valid[0]).toMatchObject({
			firstName: 'Jane',
			allergies: 'Peroxide',
			preferences: 'Mornings'
		});
	});
});
