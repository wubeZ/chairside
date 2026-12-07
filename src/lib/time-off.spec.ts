import { describe, expect, it } from 'vitest';
import { offMinutesOn, overlapsTimeOff, type TimeOff } from './time-off';

const days: TimeOff = {
	startDate: '2026-01-12',
	endDate: '2026-01-13',
	startTime: null,
	endTime: null
};
// As the database returns it, with seconds.
const afternoon: TimeOff = {
	startDate: '2026-01-12',
	endDate: '2026-01-12',
	startTime: '14:00:00',
	endTime: '17:00:00'
};

const local = (date: string, time: string) => ({ date, time });

describe('offMinutesOn', () => {
	it('covers every minute of each whole day off, and no other day', () => {
		expect(offMinutesOn(days, '2026-01-12')).toEqual({ start: 0, end: 1440 });
		expect(offMinutesOn(days, '2026-01-13')).toEqual({ start: 0, end: 1440 });
		expect(offMinutesOn(days, '2026-01-14')).toBeNull();
	});

	it('covers only the times of part-day time off', () => {
		expect(offMinutesOn(afternoon, '2026-01-12')).toEqual({ start: 840, end: 1020 });
		expect(offMinutesOn(afternoon, '2026-01-11')).toBeNull();
	});
});

describe('overlapsTimeOff', () => {
	it.each([
		['inside it', '15:00', '16:00', true],
		['across its start', '13:30', '14:30', true],
		['across its end', '16:30', '17:30', true],
		['around it', '13:00', '18:00', true],
		['ending as it starts', '13:00', '14:00', false],
		['starting as it ends', '17:00', '18:00', false],
		['in the morning', '09:00', '10:00', false]
	])('part-day time off: an appointment %s', (_name, start, end, overlaps) => {
		const result = overlapsTimeOff(afternoon, local('2026-01-12', start), local('2026-01-12', end));
		expect(result).toBe(overlaps);
	});

	it('whole days: any time on them overlaps, and the days either side don’t', () => {
		const at = (date: string) => [local(date, '10:00'), local(date, '11:00')] as const;

		expect(overlapsTimeOff(days, ...at('2026-01-12'))).toBe(true);
		expect(overlapsTimeOff(days, ...at('2026-01-13'))).toBe(true);
		expect(overlapsTimeOff(days, ...at('2026-01-11'))).toBe(false);
		expect(overlapsTimeOff(days, ...at('2026-01-14'))).toBe(false);
	});

	it('whole days: an appointment running into the first day overlaps', () => {
		const late = [local('2026-01-11', '23:30'), local('2026-01-12', '00:30')] as const;
		const endsAtMidnight = [local('2026-01-11', '23:00'), local('2026-01-12', '00:00')] as const;

		expect(overlapsTimeOff(days, ...late)).toBe(true);
		expect(overlapsTimeOff(days, ...endsAtMidnight)).toBe(false);
	});
});
