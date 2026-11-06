import { describe, expect, it } from 'vitest';
import { DAYS, dayName, parseOpeningHours } from './opening-hours';

function form(fields: Record<string, string>) {
	const data = new FormData();
	for (const [key, value] of Object.entries(fields)) data.set(key, value);
	return data;
}

describe('parseOpeningHours', () => {
	it('treats unchecked days as closed, ignoring their times', () => {
		const hours = parseOpeningHours(
			form({
				mon_isOpen: 'on',
				mon_open: '09:00',
				mon_close: '17:30',
				tue_open: 'garbage',
				tue_close: 'garbage'
			})
		);

		expect(hours?.mon).toEqual({ open: '09:00', close: '17:30' });
		for (const day of DAYS.filter((candidate) => candidate !== 'mon')) {
			expect(hours?.[day]).toBeNull();
		}
	});

	it.each([
		['closing before opening', '18:00', '09:00'],
		['closing equal to opening', '09:00', '09:00'],
		['an invalid hour', '25:00', '26:00'],
		['an empty time', '', '18:00'],
		['a non-time value', 'nine', 'six']
	])('rejects %s', (_name, open, close) => {
		expect(
			parseOpeningHours(form({ mon_isOpen: 'on', mon_open: open, mon_close: close }))
		).toBeNull();
	});
});

describe('dayName', () => {
	it('starts the week on Monday and follows the locale', () => {
		expect(dayName('mon', 'en-US')).toBe('Monday');
		expect(dayName('sun', 'en-US')).toBe('Sunday');
		expect(dayName('mon', 'fr-FR')).toBe('lundi');
	});
});
