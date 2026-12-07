import { describe, expect, it } from 'vitest';
import { defaultOpeningHours, type OpeningHours } from '#lib/opening-hours.ts';
import { freeTimes, type Candidate, type FreeTimeInput } from './free-times';

// Monday 2030-01-07. Default hours are 09:00 to 18:00 on weekdays.
const MONDAY = '2030-01-07';
const at = (time: string, date = MONDAY) => new Date(`${date}T${time}:00Z`);

const stylist = (id: string, change: Partial<Candidate> = {}): Candidate => ({
	id,
	hours: defaultOpeningHours(),
	timeOff: [],
	busy: [],
	...change
});

const input = (change: Partial<FreeTimeInput> = {}): FreeTimeInput => ({
	date: MONDAY,
	zone: 'UTC',
	locationHours: defaultOpeningHours(),
	candidates: [stylist('sam')],
	durationMinutes: 60,
	bufferMinutes: 0,
	now: at('06:00'),
	minNoticeMinutes: 0,
	maxDaysAhead: 60,
	...change
});

const times = (change: Partial<FreeTimeInput> = {}) =>
	freeTimes(input(change)).map((row) => row.time);

describe('freeTimes', () => {
	it('offers quarter hours where the whole service fits in opening hours', () => {
		const result = times();
		expect(result[0]).toBe('09:00');
		expect(result.at(-1)).toBe('17:00');
		expect(result).toHaveLength(33);
	});

	it('keeps to the stylist’s own hours at the location', () => {
		const hours: OpeningHours = {
			...defaultOpeningHours(),
			mon: { open: '12:00', close: '15:00' }
		};
		const result = times({ candidates: [stylist('sam', { hours })] });
		expect(result[0]).toBe('12:00');
		expect(result.at(-1)).toBe('14:00');
	});

	it('offers nothing when the location is closed or the stylist is off', () => {
		expect(times({ date: '2030-01-13' })).toEqual([]);
		const off = stylist('sam', {
			timeOff: [{ startDate: '2030-01-06', endDate: '2030-01-08', startTime: null, endTime: null }]
		});
		expect(times({ candidates: [off] })).toEqual([]);
		expect(times({ candidates: [stylist('sam', { hours: null })] })).toEqual([]);
	});

	it('keeps the service out of part-day time off, though its buffer may run into it', () => {
		const timeOff = [
			{ startDate: MONDAY, endDate: MONDAY, startTime: '12:00:00', endTime: '14:00:00' }
		];
		const result = times({ candidates: [stylist('sam', { timeOff })], bufferMinutes: 15 });

		// 11:00 + 60 ends right as the time off starts; its buffer is cleanup.
		expect(result).toContain('11:00');
		expect(result).not.toContain('11:15');
		expect(result).not.toContain('13:45');
		expect(result).toContain('14:00');
	});

	it('avoids existing bookings and their buffers, and leaves room for its own buffer', () => {
		// Booked 11:00 to 12:00, then 15 minutes of buffer.
		const busy = [{ start: at('11:00'), end: at('12:15') }];
		const result = times({ candidates: [stylist('sam', { busy })], bufferMinutes: 15 });

		// 09:45 + 60 + 15 ends at 11:00, right where the booking starts.
		expect(result).toContain('09:45');
		expect(result).not.toContain('10:00');
		expect(result).not.toContain('12:00');
		expect(result).toContain('12:15');
	});

	it('respects the minimum notice and how far ahead clients can book', () => {
		expect(times({ now: at('10:20'), minNoticeMinutes: 60 })[0]).toBe('11:30');
		expect(times({ now: at('06:00', '2029-12-01'), maxDaysAhead: 14 })).toEqual([]);
		expect(times({ now: at('06:00', '2030-01-08') })).toEqual([]);
	});

	it('lists the least busy stylist first, so "anyone" spreads the work', () => {
		const busy = [{ start: at('16:00'), end: at('17:00') }];
		const [first] = freeTimes(input({ candidates: [stylist('alex', { busy }), stylist('sam')] }));
		expect(first?.staffIds).toEqual(['sam', 'alex']);
	});

	it('skips times the clocks jump over', () => {
		// In New York the clocks go from 02:00 to 03:00 on 10 March 2030, a Sunday.
		const sunday: OpeningHours = {
			...defaultOpeningHours(),
			sun: { open: '00:00', close: '06:00' }
		};
		const result = times({
			date: '2030-03-10',
			zone: 'America/New_York',
			locationHours: sunday,
			candidates: [stylist('sam', { hours: sunday })],
			now: at('00:00', '2030-03-09')
		});
		expect(result).toContain('01:45');
		expect(result).not.toContain('02:30');
		expect(result).toContain('03:00');
	});
});
