import { describe, expect, it } from 'vitest';
import {
	addDays,
	dayBounds,
	dayOfWeek,
	formatMinutes,
	localToUtc,
	toLocal,
	todayIn,
	weekDates
} from './time';

describe('localToUtc', () => {
	it('uses the location’s time zone, including its daylight saving offset', () => {
		// New York is UTC-5 in January and UTC-4 in July.
		expect(localToUtc('2026-01-15', '09:00', 'America/New_York')?.toISOString()).toBe(
			'2026-01-15T14:00:00.000Z'
		);
		expect(localToUtc('2026-07-15', '09:00', 'America/New_York')?.toISOString()).toBe(
			'2026-07-15T13:00:00.000Z'
		);
	});

	it('handles zones with no daylight saving and with half-hour offsets', () => {
		expect(localToUtc('2026-07-15', '09:00', 'Africa/Addis_Ababa')?.toISOString()).toBe(
			'2026-07-15T06:00:00.000Z'
		);
		expect(localToUtc('2026-07-15', '09:00', 'Asia/Kolkata')?.toISOString()).toBe(
			'2026-07-15T03:30:00.000Z'
		);
	});

	it('rejects a time skipped when the clocks go forward', () => {
		// On 8 March 2026 New York jumps from 02:00 to 03:00.
		expect(localToUtc('2026-03-08', '02:30', 'America/New_York')).toBeNull();
		expect(localToUtc('2026-03-08', '03:00', 'America/New_York')?.toISOString()).toBe(
			'2026-03-08T07:00:00.000Z'
		);
	});

	it('picks the first occurrence of a time repeated when the clocks go back', () => {
		// On 1 November 2026 New York repeats 01:00 to 02:00, first at UTC-4.
		expect(localToUtc('2026-11-01', '01:30', 'America/New_York')?.toISOString()).toBe(
			'2026-11-01T05:30:00.000Z'
		);
	});

	it('rejects impossible dates', () => {
		expect(localToUtc('2026-02-30', '09:00', 'UTC')).toBeNull();
	});
});

describe('dayBounds', () => {
	const hours = (date: string, zone: string) => {
		const { start, end } = dayBounds(date, zone);
		return (end.getTime() - start.getTime()) / 3_600_000;
	};

	it('makes clock-change days 23 and 25 hours long', () => {
		expect(hours('2026-03-08', 'America/New_York')).toBe(23);
		expect(hours('2026-11-01', 'America/New_York')).toBe(25);
		expect(hours('2026-06-15', 'America/New_York')).toBe(24);
	});

	it('starts at local midnight', () => {
		expect(dayBounds('2026-01-15', 'Asia/Tokyo').start.toISOString()).toBe(
			'2026-01-14T15:00:00.000Z'
		);
	});
});

describe('toLocal and todayIn', () => {
	it('round-trips with localToUtc', () => {
		const instant = localToUtc('2026-07-15', '14:45', 'Europe/Paris') as Date;

		expect(toLocal(instant, 'Europe/Paris')).toEqual({
			date: '2026-07-15',
			time: '14:45',
			minutes: 14 * 60 + 45
		});
	});

	it('gives a different date on either side of the date line', () => {
		const now = new Date('2026-07-15T23:30:00Z');

		expect(todayIn('UTC', now)).toBe('2026-07-15');
		expect(todayIn('Asia/Tokyo', now)).toBe('2026-07-16');
		expect(todayIn('Pacific/Honolulu', now)).toBe('2026-07-15');
	});
});

describe('calendar dates', () => {
	it('adds days across months, and across clock changes without drifting', () => {
		expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
		expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
		expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
	});

	it('finds the day of the week', () => {
		expect(dayOfWeek('2026-01-12')).toBe('mon');
		expect(dayOfWeek('2026-01-18')).toBe('sun');
	});

	it('builds a Monday-to-Sunday week from any day in it', () => {
		const week = [
			'2026-01-12',
			'2026-01-13',
			'2026-01-14',
			'2026-01-15',
			'2026-01-16',
			'2026-01-17',
			'2026-01-18'
		];

		expect(weekDates('2026-01-12')).toEqual(week);
		expect(weekDates('2026-01-15')).toEqual(week);
		expect(weekDates('2026-01-18')).toEqual(week);
	});

	it('starts the week on Sunday or Saturday when the company chooses', () => {
		// 2026-01-15 is a Thursday.
		expect(weekDates('2026-01-15', 7)).toEqual([
			'2026-01-11',
			'2026-01-12',
			'2026-01-13',
			'2026-01-14',
			'2026-01-15',
			'2026-01-16',
			'2026-01-17'
		]);
		expect(weekDates('2026-01-15', 6)[0]).toBe('2026-01-10');
		// The first day of the week is the start of its own week.
		expect(weekDates('2026-01-11', 7)[0]).toBe('2026-01-11');
		expect(weekDates('2026-01-10', 6)[0]).toBe('2026-01-10');
	});
});

describe('formatMinutes', () => {
	it('follows the company’s 12 or 24-hour format', () => {
		expect(formatMinutes(14 * 60 + 30, 'en-GB')).toBe('14:30');
		expect(formatMinutes(14 * 60 + 30, 'en-US').replace(/\s/g, ' ')).toBe('2:30 PM');
	});
});
