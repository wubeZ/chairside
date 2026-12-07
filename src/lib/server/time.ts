import { DateTime } from 'luxon';
import { DAYS, type Day } from '#lib/opening-hours.ts';

/**
 * Converts a wall-clock time at a location to an instant. Returns null for a time that doesn't
 * exist because the clocks went forward. When the clocks go back and a time happens twice, this
 * picks the first occurrence.
 */
export function localToUtc(date: string, time: string, zone: string): Date | null {
	const local = DateTime.fromISO(`${date}T${time}`, { zone });
	if (!local.isValid || local.toFormat('HH:mm') !== time) return null;

	const earliest = Math.min(...local.getPossibleOffsets().map((option) => option.toMillis()));
	return new Date(earliest);
}

/** A local day as instants. Not always 24 hours apart, because of daylight saving. */
export function dayBounds(date: string, zone: string): { start: Date; end: Date } {
	const start = DateTime.fromISO(date, { zone }).startOf('day');
	return { start: start.toJSDate(), end: start.plus({ days: 1 }).toJSDate() };
}

export function toLocal(instant: Date, zone: string) {
	const local = DateTime.fromJSDate(instant, { zone });
	return {
		date: local.toISODate() as string,
		time: local.toFormat('HH:mm'),
		minutes: local.hour * 60 + local.minute
	};
}

export function todayIn(zone: string, now: Date = new Date()): string {
	return toLocal(now, zone).date;
}

const parseDate = (date: string) => DateTime.fromISO(date, { zone: 'utc' });

export function addDays(date: string, days: number): string {
	return parseDate(date).plus({ days }).toISODate() as string;
}

export function dayOfWeek(date: string): Day {
	return DAYS[parseDate(date).weekday - 1] as Day;
}

/**
 * The seven dates of the week containing `date`. `weekStart` is the ISO weekday the week
 * starts on: 1 for Monday, 7 for Sunday.
 */
export function weekDates(date: string, weekStart = 1): string[] {
	const first = addDays(date, -((parseDate(date).weekday - weekStart + 7) % 7));
	return Array.from({ length: 7 }, (_, index) => addDays(first, index));
}

export function formatInstant(instant: Date, locale: string, zone: string): string {
	return new Intl.DateTimeFormat(locale, {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone: zone
	}).format(instant);
}

export function formatTime(instant: Date, locale: string, zone: string): string {
	return new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: zone }).format(instant);
}

/** Formats minutes since midnight, for the calendar's time labels. */
export function formatMinutes(minutes: number, locale: string): string {
	return new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' }).format(
		Date.UTC(2000, 0, 1, 0, minutes)
	);
}

/** Formats a range of minutes since midnight, such as "2:00 – 5:00 PM". */
export function formatMinutesRange(start: number, end: number, locale: string): string {
	return new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' }).formatRange(
		Date.UTC(2000, 0, 1, 0, start),
		Date.UTC(2000, 0, 1, 0, end)
	);
}

export function formatLongDate(date: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, {
		weekday: 'long',
		year: 'numeric',
		month: 'long',
		day: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(`${date}T00:00:00Z`));
}

export function formatShortDay(date: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(`${date}T00:00:00Z`));
}
