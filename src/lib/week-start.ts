import { dayName, DAYS } from '#lib/opening-hours.ts';
import type { Option } from '#lib/settings-options.ts';

/** ISO weekdays a week can start on: Monday, Saturday or Sunday. Other days aren't used. */
export const WEEK_STARTS = [1, 6, 7] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];

export function isWeekStart(value: number): value is WeekStart {
	return (WEEK_STARTS as readonly number[]).includes(value);
}

/** The locale's usual first day of the week, or Monday when it's unknown or not offered. */
export function defaultWeekStart(locale: string): WeekStart {
	const info = new Intl.Locale(locale) as Intl.Locale & {
		getWeekInfo?: () => { firstDay: number };
	};
	const firstDay = info.getWeekInfo?.().firstDay ?? 1;
	return isWeekStart(firstDay) ? firstDay : 1;
}

export function weekStartOptions(locale: string): Option[] {
	return WEEK_STARTS.map((day) => ({
		value: String(day),
		label: dayName(DAYS[day - 1] as (typeof DAYS)[number], locale)
	}));
}
