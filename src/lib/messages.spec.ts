import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { m } from '#lib/paraglide/messages.js';

describe('messages/en.json', () => {
	it('has no duplicate keys, which JSON would silently resolve to the last one', () => {
		const text = readFileSync('messages/en.json', 'utf8');
		const keys = [...text.matchAll(/^\t"([^"]+)":/gm)].map((match) => match[1]);
		const duplicates = keys.filter((key, index) => keys.indexOf(key) !== index);

		expect(duplicates).toEqual([]);
	});
});

describe('counts', () => {
	it('use the singular for one and the plural otherwise', () => {
		expect(m.clients_count({ count: 1 })).toBe('1 client');
		expect(m.clients_count({ count: 0 })).toBe('0 clients');
		expect(m.services_count({ count: 2 })).toBe('2 services');
		expect(m.due_back_last_visit({ count: 1, date: 'Nov 4' })).toBe('1 visit, on Nov 4');
		expect(m.import_done_duplicates({ count: 1 })).toBe('Skipped 1 that already exists.');
	});
});
