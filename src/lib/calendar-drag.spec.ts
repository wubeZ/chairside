import { describe, expect, it } from 'vitest';
import { snapMinute, toTime } from './calendar-drag';

describe('snapMinute', () => {
	const bounds = { first: 9 * 60, last: 17 * 60 };

	it('lands on the nearest quarter hour', () => {
		// 1.25 pixels per minute, as on the day view.
		expect(snapMinute(600, 75, 1.25, bounds)).toBe(660);
		expect(snapMinute(600, 20, 1.25, bounds)).toBe(615);
		expect(snapMinute(600, 8, 1.25, bounds)).toBe(600);
		expect(snapMinute(600, -30, 1.25, bounds)).toBe(570);
	});

	it('stays inside the visible day', () => {
		expect(snapMinute(600, -1000, 1.25, bounds)).toBe(9 * 60);
		expect(snapMinute(600, 1000, 1.25, bounds)).toBe(17 * 60);
	});
});

describe('toTime', () => {
	it('formats minutes since midnight as HH:MM', () => {
		expect(toTime(9 * 60 + 5)).toBe('09:05');
		expect(toTime(13 * 60 + 45)).toBe('13:45');
		expect(toTime(0)).toBe('00:00');
	});
});
