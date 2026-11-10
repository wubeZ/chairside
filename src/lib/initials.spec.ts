import { describe, expect, it } from 'vitest';
import { initials } from './initials';

describe('initials', () => {
	it.each([
		['Jane Stone', 'JS'],
		['Mary Jo Lee', 'MJ'],
		['Cher', 'C'],
		['  ana   ávila ', 'AÁ'],
		['', '']
	])('%j gives %j', (name, expected) => {
		expect(initials(name)).toBe(expected);
	});
});
