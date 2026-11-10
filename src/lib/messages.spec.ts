import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('messages/en.json', () => {
	it('has no duplicate keys, which JSON would silently resolve to the last one', () => {
		const text = readFileSync('messages/en.json', 'utf8');
		const keys = [...text.matchAll(/^\t"([^"]+)":/gm)].map((match) => match[1]);
		const duplicates = keys.filter((key, index) => keys.indexOf(key) !== index);

		expect(duplicates).toEqual([]);
	});
});
