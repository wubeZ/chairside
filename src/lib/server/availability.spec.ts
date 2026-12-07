import { describe, expect, it } from 'vitest';
import { defaultOpeningHours, type OpeningHours } from '#lib/opening-hours.ts';
import { bookingWarnings, type WarningInput } from './availability';

// Defaults: Monday to Friday 09:00 to 18:00.
const hours: OpeningHours = defaultOpeningHours();

const base: WarningInput = {
	start: { date: '2026-01-12', time: '10:00' },
	end: { date: '2026-01-12', time: '11:00' },
	day: 'mon',
	locationHours: hours,
	staffHours: hours,
	timeOff: [],
	serviceIds: ['cut'],
	performedServiceIds: ['cut']
};

const at = (start: string, end: string) => ({
	start: { date: '2026-01-12', time: start },
	end: { date: '2026-01-12', time: end }
});

describe('bookingWarnings', () => {
	it('has nothing to say about a normal booking', () => {
		expect(bookingWarnings(base)).toEqual([]);
	});

	it('allows bookings that exactly fill the working day', () => {
		expect(bookingWarnings({ ...base, ...at('09:00', '18:00') })).toEqual([]);
	});

	it.each([
		['starts too early', '08:59', '10:00'],
		['ends too late', '17:30', '18:01'],
		['is entirely outside', '19:00', '20:00']
	])('warns when a booking %s', (_name, start, end) => {
		expect(bookingWarnings({ ...base, ...at(start, end) })).toEqual([
			'outside_staff_hours',
			'outside_opening'
		]);
	});

	it('warns about a closed day', () => {
		const sunday = {
			...base,
			day: 'sun' as const,
			start: { date: '2026-01-18', time: '10:00' },
			end: { date: '2026-01-18', time: '11:00' }
		};

		expect(bookingWarnings(sunday)).toEqual(['outside_staff_hours', 'outside_opening']);
	});

	it('checks stylist and location hours separately', () => {
		const shortShift: OpeningHours = { ...hours, mon: { open: '12:00', close: '16:00' } };

		expect(bookingWarnings({ ...base, staffHours: shortShift })).toEqual(['outside_staff_hours']);
		expect(bookingWarnings({ ...base, locationHours: shortShift })).toEqual(['outside_opening']);
	});

	it('warns when the stylist isn’t assigned to the location', () => {
		expect(bookingWarnings({ ...base, staffHours: null })).toEqual(['not_at_location']);
	});

	it('warns about a booking running past midnight', () => {
		const late = {
			...base,
			start: { date: '2026-01-12', time: '10:00' },
			end: { date: '2026-01-13', time: '01:00' }
		};

		expect(bookingWarnings(late)).toEqual(['outside_staff_hours', 'outside_opening']);
	});

	it.each([
		['covering the day', '2026-01-10', '2026-01-14', true],
		['starting that day', '2026-01-12', '2026-01-14', true],
		['ending that day', '2026-01-10', '2026-01-12', true],
		['ending the day before', '2026-01-10', '2026-01-11', false],
		['starting the day after', '2026-01-13', '2026-01-14', false]
	])('handles time off %s', (_name, startDate, endDate, warns) => {
		const warnings = bookingWarnings({
			...base,
			timeOff: [{ startDate, endDate, startTime: null, endTime: null }]
		});

		expect(warnings.includes('time_off')).toBe(warns);
	});

	it('warns only when the appointment overlaps part-day time off', () => {
		const timeOff = [
			{ startDate: '2026-01-12', endDate: '2026-01-12', startTime: '14:00', endTime: '17:00' }
		];

		expect(bookingWarnings({ ...base, ...at('13:30', '14:30'), timeOff })).toEqual(['time_off']);
		expect(bookingWarnings({ ...base, ...at('13:00', '14:00'), timeOff })).toEqual([]);
		expect(bookingWarnings({ ...base, ...at('17:00', '18:00'), timeOff })).toEqual([]);
	});

	it('warns when any chosen service isn’t one the stylist performs', () => {
		const warnings = bookingWarnings({ ...base, serviceIds: ['cut', 'colour'] });

		expect(warnings).toEqual(['service_not_performed']);
	});

	it('can report several problems at once', () => {
		const warnings = bookingWarnings({
			...base,
			...at('20:00', '21:00'),
			timeOff: [{ startDate: '2026-01-12', endDate: '2026-01-12', startTime: null, endTime: null }],
			performedServiceIds: []
		});

		expect(warnings).toEqual([
			'time_off',
			'outside_staff_hours',
			'outside_opening',
			'service_not_performed'
		]);
	});
});
