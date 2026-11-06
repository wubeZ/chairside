const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True only for real calendar dates in `YYYY-MM-DD` form, so `2026-02-30` is rejected. */
export function isValidDate(value: string): boolean {
	const match = DATE.exec(value);
	if (!match) return false;

	const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
	const parsed = new Date(Date.UTC(year, month - 1, day));
	return (
		parsed.getUTCFullYear() === year &&
		parsed.getUTCMonth() === month - 1 &&
		parsed.getUTCDate() === day
	);
}

/** Formats a calendar date as written, without any time zone shifting it to another day. */
export function formatDate(value: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
		new Date(`${value}T00:00:00Z`)
	);
}

export function formatDateRange(start: string, end: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).formatRange(
		new Date(`${start}T00:00:00Z`),
		new Date(`${end}T00:00:00Z`)
	);
}
