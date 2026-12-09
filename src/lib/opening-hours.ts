export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];

export type DayHours = { open: string; close: string };
/** Local times at the location, as `HH:MM`. `null` means closed that day. */
export type OpeningHours = Record<Day, DayHours | null>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function defaultOpeningHours(): OpeningHours {
	const weekday = { open: '09:00', close: '18:00' };
	return {
		mon: weekday,
		tue: weekday,
		wed: weekday,
		thu: weekday,
		fri: weekday,
		sat: { open: '10:00', close: '16:00' },
		sun: null
	};
}

/** Reads the fields rendered by OpeningHoursEditor. Returns null if any day is invalid. */
export function parseOpeningHours(data: FormData): OpeningHours | null {
	const hours = {} as OpeningHours;

	for (const day of DAYS) {
		if (data.get(`${day}_isOpen`) !== 'on') {
			hours[day] = null;
			continue;
		}

		const open = String(data.get(`${day}_open`) ?? '');
		const close = String(data.get(`${day}_close`) ?? '');
		if (!TIME.test(open) || !TIME.test(close) || close <= open) return null;

		hours[day] = { open, close };
	}

	return hours;
}

/** The localized weekday name; 2024-01-01 was a Monday. */
export function dayName(day: Day, locale: string): string {
	return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
		Date.UTC(2024, 0, 1 + DAYS.indexOf(day))
	);
}

/** The week's hours for display, such as Monday "9:00 AM – 6:00 PM", or null when closed. */
export function weekHours(
	hours: OpeningHours,
	locale: string
): { day: Day; name: string; hours: string | null }[] {
	const range = new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone: 'UTC' });
	const at = (time: string) => new Date(`2024-01-01T${time}:00Z`);
	return DAYS.map((day) => {
		const open = hours[day];
		return {
			day,
			name: dayName(day, locale),
			hours: open ? range.formatRange(at(open.open), at(open.close)) : null
		};
	});
}
