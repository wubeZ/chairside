import { describe, expect, it } from 'vitest';
import { defaultOpeningHours, type OpeningHours } from '#lib/opening-hours.ts';
import type { AppointmentStatus } from './appointments';
import { buildDayView, buildWeekView, type CalendarInput } from './calendar';
import { localToUtc, weekDates } from './time';

const hours = defaultOpeningHours();
const MONDAY = '2026-01-12';
const zone = 'Asia/Tokyo';

const person = (id: string, overrides: Partial<CalendarInput['assigned'][number]> = {}) => ({
	id,
	name: id.toUpperCase(),
	isActive: true,
	colorIndex: 0,
	hours,
	...overrides
});

function appt(
	staffId: string,
	start: string,
	minutes: number,
	status: AppointmentStatus = 'booked',
	date = MONDAY
) {
	const startsAt = localToUtc(date, start, zone) as Date;
	return {
		id: `${staffId}-${date}-${start}`,
		staffId,
		staffName: staffId.toUpperCase(),
		staffColor: 0,
		startsAt,
		endsAt: new Date(startsAt.getTime() + minutes * 60_000),
		status,
		clientFirstName: 'Jane',
		clientLastName: 'Doe',
		services: [{ name: 'Cut' }, { name: 'Colour' }]
	};
}

const input = (overrides: Partial<CalendarInput> = {}): CalendarInput => ({
	zone,
	locale: 'en-GB',
	locationHours: hours,
	appointments: [],
	assigned: [person('sam')],
	timeOff: [],
	...overrides
});

describe('buildDayView', () => {
	it('marks cards whose client has allergies', () => {
		const view = buildDayView(
			MONDAY,
			input({
				appointments: [
					{ ...appt('sam', '10:00', 30), clientHasAllergies: true },
					appt('sam', '11:00', 30)
				]
			})
		);

		expect(view.columns[0]?.appointments.map((card) => card.hasAllergies)).toEqual([true, false]);
	});

	it('spans the location’s and stylists’ hours, rounded out to whole hours', () => {
		const early: OpeningHours = { ...hours, mon: { open: '07:30', close: '19:15' } };

		const view = buildDayView(MONDAY, input({ assigned: [person('sam', { hours: early })] }));

		expect(view.startMinute).toBe(7 * 60);
		expect(view.endMinute).toBe(20 * 60);
		expect(view.slots[0]).toBe(7 * 60);
		expect(view.slots.at(-1)).toBe(19 * 60 + 30);
	});

	it('grows to include appointments outside normal hours', () => {
		const view = buildDayView(MONDAY, input({ appointments: [appt('sam', '21:00', 60)] }));

		expect(view.endMinute).toBe(22 * 60);
	});

	it('falls back to a default range on a closed day with nothing booked', () => {
		const view = buildDayView('2026-01-18', input());

		expect([view.startMinute, view.endMinute]).toEqual([9 * 60, 18 * 60]);
		expect(view.columns[0]?.working).toBeNull();
	});

	it('places appointments in their stylist’s column using local time', () => {
		const view = buildDayView(
			MONDAY,
			input({
				assigned: [person('sam'), person('alex')],
				appointments: [appt('alex', '10:30', 45)]
			})
		);

		expect(view.columns.map((column) => column.id)).toEqual(['sam', 'alex']);
		expect(view.columns[0]?.appointments).toEqual([]);
		expect(view.columns[1]?.appointments[0]).toMatchObject({
			startMinute: 10 * 60 + 30,
			endMinute: 11 * 60 + 15,
			timeLabel: '10:30',
			clientName: 'Jane Doe',
			serviceNames: 'Cut, Colour'
		});
	});

	it('lists cancelled appointments and no-shows separately', () => {
		const view = buildDayView(
			MONDAY,
			input({
				appointments: [
					appt('sam', '10:00', 60, 'cancelled'),
					appt('sam', '10:00', 60, 'no_show'),
					appt('sam', '10:00', 60, 'completed')
				]
			})
		);

		expect(view.columns[0]?.appointments.map((card) => card.status)).toEqual(['completed']);
		expect(view.offGrid.map((card) => card.status)).toEqual(['cancelled', 'no_show']);
	});

	it('hides inactive stylists, unless they have an appointment that day', () => {
		const assigned = [person('sam'), person('gone', { isActive: false })];

		expect(buildDayView(MONDAY, input({ assigned })).columns.map((c) => c.id)).toEqual(['sam']);
		expect(
			buildDayView(
				MONDAY,
				input({ assigned, appointments: [appt('gone', '10:00', 60)] })
			).columns.map((c) => c.id)
		).toEqual(['sam', 'gone']);
	});

	it('shows a stylist no longer assigned here if they have an appointment', () => {
		const view = buildDayView(MONDAY, input({ appointments: [appt('moved', '10:00', 60)] }));

		expect(view.columns.at(-1)).toMatchObject({ id: 'moved', name: 'MOVED', working: null });
	});

	it('marks time off only on the days it covers', () => {
		const timeOff = [
			{ staffId: 'sam', startDate: MONDAY, endDate: MONDAY, startTime: null, endTime: null }
		];

		expect(buildDayView(MONDAY, input({ timeOff })).columns[0]?.isOff).toBe(true);
		expect(buildDayView('2026-01-13', input({ timeOff })).columns[0]?.isOff).toBe(false);
	});

	it('shows part-day time off as times in the column, not as a day off', () => {
		const timeOff = [
			{
				staffId: 'sam',
				startDate: MONDAY,
				endDate: MONDAY,
				startTime: '14:00:00',
				endTime: '17:00:00'
			}
		];
		const [column] = buildDayView(MONDAY, input({ timeOff })).columns;

		expect(column?.isOff).toBe(false);
		expect(column?.partDayOff).toEqual([
			{ startMinute: 840, endMinute: 1020, label: expect.stringMatching(/^14:00\s?–\s?17:00$/) }
		]);
		expect(buildDayView('2026-01-13', input({ timeOff })).columns[0]?.partDayOff).toEqual([]);
	});

	it('clips an appointment crossing midnight to each day', () => {
		const late = appt('sam', '23:00', 120);

		const first = buildDayView(MONDAY, input({ appointments: [late] }));
		const second = buildDayView('2026-01-13', input({ appointments: [late] }));

		expect(first.columns[0]?.appointments[0]).toMatchObject({
			startMinute: 23 * 60,
			endMinute: 24 * 60
		});
		expect(second.columns[0]?.appointments[0]).toMatchObject({ startMinute: 0, endMinute: 60 });
	});

	it('positions by wall-clock time on a clock-change day', () => {
		const newYork = 'America/New_York';
		const startsAt = localToUtc('2026-03-08', '09:00', newYork) as Date;

		const view = buildDayView(
			'2026-03-08',
			input({
				zone: newYork,
				appointments: [
					{
						...appt('sam', '09:00', 60),
						startsAt,
						endsAt: new Date(startsAt.getTime() + 3_600_000)
					}
				]
			})
		);

		expect(view.columns[0]?.appointments[0]).toMatchObject({
			startMinute: 9 * 60,
			endMinute: 10 * 60,
			timeLabel: '09:00'
		});
	});
});

describe('buildWeekView', () => {
	const dates = weekDates(MONDAY);

	it('groups appointments by stylist and local day', () => {
		const view = buildWeekView(
			dates,
			input({
				appointments: [appt('sam', '10:00', 60), appt('sam', '10:00', 60, 'booked', '2026-01-14')]
			})
		);

		const days = view.rows[0]?.days;
		expect(days).toHaveLength(7);
		expect(days?.[0]?.appointments).toHaveLength(1);
		expect(days?.[1]?.appointments).toHaveLength(0);
		expect(days?.[2]?.appointments).toHaveLength(1);
	});

	it('marks bookings that clients made online', () => {
		const view = buildWeekView(
			dates,
			input({
				appointments: [{ ...appt('sam', '10:00', 60), source: 'online' }, appt('sam', '12:00', 60)]
			})
		);
		expect(view.rows[0]?.days[0]?.appointments.map((card) => card.online)).toEqual([true, false]);
	});

	it('gives each card its local start and end in minutes', () => {
		const view = buildWeekView(dates, input({ appointments: [appt('sam', '10:00', 60)] }));

		expect(view.rows[0]?.days[0]?.appointments[0]).toMatchObject({
			startMinute: 600,
			endMinute: 660
		});
	});

	it('uses the location’s date, not UTC', () => {
		// 01:00 on Tuesday in Tokyo is still Monday in UTC.
		const view = buildWeekView(
			dates,
			input({ appointments: [appt('sam', '01:00', 60, 'booked', '2026-01-13')] })
		);

		expect(view.rows[0]?.days[0]?.appointments).toHaveLength(0);
		expect(view.rows[0]?.days[1]?.appointments).toHaveLength(1);
	});

	it('leaves out cancelled appointments and marks time off', () => {
		const view = buildWeekView(
			dates,
			input({
				appointments: [appt('sam', '10:00', 60, 'cancelled')],
				timeOff: [
					{
						staffId: 'sam',
						startDate: MONDAY,
						endDate: '2026-01-13',
						startTime: null,
						endTime: null
					}
				]
			})
		);

		expect(view.rows[0]?.days[0]?.appointments).toEqual([]);
		expect(view.rows[0]?.days.map((day) => day.isOff).filter(Boolean)).toHaveLength(2);
	});
});
