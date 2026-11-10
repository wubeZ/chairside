import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
	it('quotes every cell, escapes quotes and keeps commas and line breaks', () => {
		const csv = toCsv(['Name', 'Notes'], [['Doe, Jane', 'Says "hi"\nand bye']]);

		expect(csv).toBe('﻿"Name","Notes"\r\n"Doe, Jane","Says ""hi""\nand bye"\r\n');
	});

	it.each(['=HYPERLINK("http://evil")', '+1+2', '-2+3', '@SUM(A1)', '\t=1'])(
		'stops %j running as a formula',
		(value) => {
			const csv = toCsv(['Value'], [[value]]);

			expect(csv).toContain(`"'${value.replaceAll('"', '""')}"`);
		}
	);

	it('writes numbers and empty values plainly', () => {
		expect(toCsv(['A', 'B', 'C'], [[42, null, undefined]])).toBe('﻿"A","B","C"\r\n"42","",""\r\n');
	});
});
