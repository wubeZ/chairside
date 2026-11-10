import { describe, expect, it } from 'vitest';
import { nowIndexIn } from './now-marker';

describe('nowIndexIn', () => {
	const day = [{ endMinute: 600 }, { endMinute: 690 }, { endMinute: 900 }];

	it('goes before the first appointment that is not over', () => {
		expect(nowIndexIn(day, 540)).toBe(0);
		expect(nowIndexIn(day, 600)).toBe(1);
		// An appointment in progress counts as not over.
		expect(nowIndexIn(day, 650)).toBe(1);
	});

	it('goes after the last appointment once the day is done', () => {
		expect(nowIndexIn(day, 1000)).toBe(3);
		expect(nowIndexIn([], 1000)).toBe(0);
	});
});
