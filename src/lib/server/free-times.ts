import type { OpeningHours } from '#lib/opening-hours.ts';
import { addDays, dayOfWeek, localToUtc, todayIn } from '#lib/server/time.ts';
import { offMinutesOn, type TimeOff } from '#lib/time-off.ts';

/** Online bookings start on quarter hours. */
export const FREE_TIME_STEP = 15;
const MS_PER_MINUTE = 60_000;

export type Candidate = {
	id: string;
	/** Their hours at this location, or null if they don't work there at all. */
	hours: OpeningHours | null;
	/** Whole days or part of a day off, local to the location. */
	timeOff: TimeOff[];
	/** Everything that blocks them, at any location: start to end plus buffer. */
	busy: { start: Date; end: Date }[];
};

export type FreeTimeInput = {
	/** The local day at the location. */
	date: string;
	zone: string;
	locationHours: OpeningHours;
	/** Stylists who can do every chosen service and take online bookings. */
	candidates: Candidate[];
	durationMinutes: number;
	bufferMinutes: number;
	now: Date;
	minNoticeMinutes: number;
	maxDaysAhead: number;
};

export type FreeTime = {
	/** Local HH:MM at the location. */
	time: string;
	startsAt: Date;
	/** Stylists free for the whole appointment and its buffer, fewest bookings that day first. */
	staffIds: string[];
};

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const toTime = (minute: number) =>
	`${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/**
 * The times a client can book on one day. A time is free for a stylist when the service fits in
 * the location's opening hours and the stylist's hours there, the service doesn't overlap their
 * time off, and nothing they have overlaps the service and its buffer. The buffer may run past
 * closing or into time off, like cleanup someone else can finish.
 * The database's double-booking rule still decides the final booking.
 */
export function freeTimes(input: FreeTimeInput): FreeTime[] {
	const today = todayIn(input.zone, input.now);
	if (input.date < today || input.date > addDays(today, input.maxDaysAhead)) return [];

	const day = dayOfWeek(input.date);
	const opening = input.locationHours[day];
	if (!opening) return [];

	const earliest = input.now.getTime() + input.minNoticeMinutes * MS_PER_MINUTE;
	const busyCount = (candidate: Candidate) => candidate.busy.length;

	const working = input.candidates
		.filter((candidate) => candidate.hours?.[day])
		.map((candidate) => {
			const hours = candidate.hours![day]!;
			return {
				candidate,
				// The service has to fit inside both the location's hours and the stylist's.
				first: Math.max(toMinutes(opening.open), toMinutes(hours.open)),
				last: Math.min(toMinutes(opening.close), toMinutes(hours.close)) - input.durationMinutes,
				off: candidate.timeOff
					.map((entry) => offMinutesOn(entry, input.date))
					.filter((range) => range !== null)
			};
		})
		.filter(({ off }) => !off.some((range) => range.start === 0 && range.end === 24 * 60));

	const results: FreeTime[] = [];
	for (let minute = 0; minute < 24 * 60; minute += FREE_TIME_STEP) {
		const time = toTime(minute);
		const startsAt = localToUtc(input.date, time, input.zone);
		// Missing when the clocks go forward over this time.
		if (!startsAt || startsAt.getTime() < earliest) continue;

		const blockedUntil = new Date(
			startsAt.getTime() + (input.durationMinutes + input.bufferMinutes) * MS_PER_MINUTE
		);
		const free = working
			.filter(({ first, last }) => minute >= first && minute <= last)
			.filter(({ off }) =>
				off.every((range) => range.end <= minute || range.start >= minute + input.durationMinutes)
			)
			.filter(({ candidate }) =>
				candidate.busy.every((slot) => slot.end <= startsAt || slot.start >= blockedUntil)
			)
			.map(({ candidate }) => candidate)
			.sort((a, b) => busyCount(a) - busyCount(b) || a.id.localeCompare(b.id));

		if (free.length > 0) {
			results.push({ time, startsAt, staffIds: free.map((candidate) => candidate.id) });
		}
	}
	return results;
}
