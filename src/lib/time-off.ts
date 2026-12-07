/**
 * Time off is whole days, inclusive, or part of one day, with both times set. Dates and times are
 * local to the location the stylist is working at.
 */
export type TimeOff = {
	startDate: string;
	endDate: string;
	/** `HH:MM`, or `HH:MM:SS` as the database returns it. Null for whole days. */
	startTime: string | null;
	endTime: string | null;
};

const MINUTES_PER_DAY = 24 * 60;

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** `HH:MM`, dropping the seconds the database adds. */
export const shortTime = (time: string) => time.slice(0, 5);

export const isPartDay = (entry: TimeOff) => entry.startTime !== null && entry.endTime !== null;

/** Local minutes of `date` that the time off covers, as [start, end), or null if none. */
export function offMinutesOn(entry: TimeOff, date: string): { start: number; end: number } | null {
	if (date < entry.startDate || date > entry.endDate) return null;
	return {
		start: entry.startTime ? toMinutes(entry.startTime) : 0,
		end: entry.endTime ? toMinutes(entry.endTime) : MINUTES_PER_DAY
	};
}

/** True when local `start` to `end` overlaps the time off. Touching ends don't count. */
export function overlapsTimeOff(
	entry: TimeOff,
	start: { date: string; time: string },
	end: { date: string; time: string }
): boolean {
	// "24:00" sorts after every real time, so a whole day runs to the end of its last day.
	const offStart = `${entry.startDate} ${entry.startTime ? shortTime(entry.startTime) : '00:00'}`;
	const offEnd = `${entry.endDate} ${entry.endTime ? shortTime(entry.endTime) : '24:00'}`;
	return `${start.date} ${start.time}` < offEnd && `${end.date} ${end.time}` > offStart;
}
