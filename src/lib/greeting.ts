export type PartOfDay = 'morning' | 'afternoon' | 'evening';

/** Morning from 5:00, afternoon from 12:00, evening from 18:00 until 5:00. */
export function partOfDay(minutesSinceMidnight: number): PartOfDay {
	const hour = Math.floor(minutesSinceMidnight / 60);
	if (hour >= 5 && hour < 12) return 'morning';
	if (hour >= 12 && hour < 18) return 'afternoon';
	return 'evening';
}

/** The first word of a name, for a friendly greeting. */
export function firstName(name: string): string {
	return name.trim().split(/\s+/)[0] ?? '';
}
