import { describe, expect, it } from 'vitest';
import { firstName, partOfDay } from './greeting';

describe('partOfDay', () => {
	it.each([
		[0, 'evening'],
		[4 * 60 + 59, 'evening'],
		[5 * 60, 'morning'],
		[11 * 60 + 59, 'morning'],
		[12 * 60, 'afternoon'],
		[17 * 60 + 59, 'afternoon'],
		[18 * 60, 'evening'],
		[23 * 60 + 59, 'evening']
	])('minute %i is %s', (minute, part) => {
		expect(partOfDay(minute)).toBe(part);
	});
});

describe('firstName', () => {
	it('uses the first word, ignoring extra spaces', () => {
		expect(firstName('  Demo   Owner ')).toBe('Demo');
		expect(firstName('Cher')).toBe('Cher');
	});
});
