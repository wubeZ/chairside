import { describe, expect, it } from 'vitest';
import { formatMoney, minorToInput, parseMoney } from './money';

describe('parseMoney', () => {
	it.each([
		['45', 'USD', 4500],
		['45.5', 'USD', 4550],
		['45.50', 'USD', 4550],
		['45,50', 'EUR', 4550],
		['  45.50  ', 'USD', 4550],
		['0', 'USD', 0],
		['0.07', 'USD', 7],
		['19.99', 'USD', 1999],
		['1.10', 'USD', 110],
		['1000', 'JPY', 1000],
		['1.234', 'KWD', 1234]
	])('reads %s %s as %i minor units', (input, currency, expected) => {
		expect(parseMoney(input, currency)).toBe(expected);
	});

	it.each([
		['', 'USD'],
		['abc', 'USD'],
		['-5', 'USD'],
		['45.', 'USD'],
		['.50', 'USD'],
		['$45', 'USD'],
		['1e3', 'USD'],
		['1.234', 'USD'],
		['1,000', 'USD'],
		['1,000.50', 'USD'],
		['100.5', 'JPY'],
		['99999999999', 'USD']
	])('rejects %j in %s', (input, currency) => {
		expect(parseMoney(input, currency)).toBeNull();
	});
});

describe('minorToInput', () => {
	it.each([
		[4550, 'USD', '45.50'],
		[7, 'USD', '0.07'],
		[0, 'USD', '0.00'],
		[1000, 'JPY', '1000'],
		[1234, 'KWD', '1.234']
	])('shows %i %s as %s', (minor, currency, expected) => {
		expect(minorToInput(minor, currency)).toBe(expected);
	});

	it('round-trips through parseMoney', () => {
		for (const minor of [0, 1, 99, 100, 1999, 123456]) {
			expect(parseMoney(minorToInput(minor, 'USD'), 'USD')).toBe(minor);
		}
	});
});

describe('formatMoney', () => {
	it('follows the currency and the company format', () => {
		expect(formatMoney(4550, 'USD', 'en-US')).toBe('$45.50');
		expect(formatMoney(1000, 'JPY', 'en-US')).toBe('¥1,000');
		// Non-breaking space, as Intl formats it.
		expect(formatMoney(4550, 'EUR', 'de-DE')).toBe('45,50 €');
	});
});
