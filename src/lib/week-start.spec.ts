import { describe, expect, it } from 'vitest';
import { defaultWeekStart, weekStartOptions } from './week-start';

describe('defaultWeekStart', () => {
	it.each([
		['en-US', 7],
		['pt-BR', 7],
		['en-GB', 1],
		['de-DE', 1],
		['ar-EG', 6]
	])('uses the usual first day for %s', (locale, day) => {
		expect(defaultWeekStart(locale)).toBe(day);
	});

	it('falls back to Monday for a first day the app does not offer', () => {
		// The Maldives start the week on Friday.
		expect(defaultWeekStart('dv-MV')).toBe(1);
	});
});

describe('weekStartOptions', () => {
	it('names the offered days in the company’s language', () => {
		expect(weekStartOptions('en-US')).toEqual([
			{ value: '1', label: 'Monday' },
			{ value: '6', label: 'Saturday' },
			{ value: '7', label: 'Sunday' }
		]);
		expect(weekStartOptions('de-DE').map((option) => option.label)).toEqual([
			'Montag',
			'Samstag',
			'Sonntag'
		]);
	});
});
