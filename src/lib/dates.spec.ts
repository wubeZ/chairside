import { describe, expect, it } from 'vitest';
import { formatDate, formatDateRange, formatTimeOff, isValidDate } from './dates';

describe('isValidDate', () => {
	it.each(['2026-01-31', '2024-02-29', '2026-12-01'])('accepts %s', (value) => {
		expect(isValidDate(value)).toBe(true);
	});

	it.each(['', 'tomorrow', '2026-02-30', '2025-02-29', '2026-13-01', '2026-1-1', '01/02/2026'])(
		'rejects %j',
		(value) => {
			expect(isValidDate(value)).toBe(false);
		}
	);
});

describe('formatting', () => {
	it('keeps the calendar date as written', () => {
		expect(formatDate('2026-03-01', 'en-US')).toBe('Mar 1, 2026');
	});

	it('shows a single day when a range starts and ends on it', () => {
		expect(formatDateRange('2026-03-01', '2026-03-01', 'en-US')).toBe('Mar 1, 2026');
	});

	it('shows both ends of a range', () => {
		const text = formatDateRange('2026-03-01', '2026-03-05', 'en-US');

		expect(text).toContain('Mar');
		expect(text).toContain('1');
		expect(text).toContain('5');
	});
});

describe('formatTimeOff', () => {
	it('shows whole days as a date range', () => {
		const entry = {
			startDate: '2026-03-01',
			endDate: '2026-03-01',
			startTime: null,
			endTime: null
		};
		expect(formatTimeOff(entry, 'en-US')).toBe('Mar 1, 2026');
	});

	it('shows part of a day as the date and its times', () => {
		const entry = {
			startDate: '2026-03-01',
			endDate: '2026-03-01',
			startTime: '14:00:00',
			endTime: '17:30:00'
		};
		expect(formatTimeOff(entry, 'en-US')).toMatch(/^Mar 1, 2026, 2:00\s?–\s?5:30\sPM$/);
	});
});
