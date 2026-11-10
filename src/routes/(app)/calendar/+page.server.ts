import { error } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { getCalendarData } from '#lib/server/appointments.ts';
import { buildDayView, buildWeekView } from '#lib/server/calendar.ts';
import { getLocation } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import {
	addDays,
	dayBounds,
	formatLongDate,
	formatMinutes,
	formatShortDay,
	todayIn,
	weekDates
} from '#lib/server/time.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const { companyId } = requireTenant(locals);
	const { activeLocationId, company } = await parent();

	if (activeLocationId === 'all') return { calendar: null };

	const location = await getLocation(companyId, activeLocationId);
	if (!location) error(404);

	const zone = location.timeZone;
	const today = todayIn(zone);
	const requested = url.searchParams.get('date') ?? '';
	const date = isValidDate(requested) ? requested : today;
	const view = url.searchParams.get('view') === 'week' ? ('week' as const) : ('day' as const);

	const dates = view === 'week' ? weekDates(date, company.weekStart) : [date];
	const firstDate = dates[0] as string;
	const lastDate = dates.at(-1) as string;

	const data = await getCalendarData(companyId, location.id, {
		start: dayBounds(firstDate, zone).start,
		end: dayBounds(lastDate, zone).end,
		firstDate,
		lastDate
	});
	const input = {
		...data,
		zone,
		locale: company.locale,
		locationHours: location.openingHours
	};
	const step = view === 'week' ? 7 : 1;

	const shared = {
		locationName: location.name,
		zone,
		date,
		today,
		previous: addDays(date, -step),
		next: addDays(date, step),
		heading:
			view === 'week'
				? `${formatLongDate(firstDate, company.locale)} – ${formatLongDate(lastDate, company.locale)}`
				: formatLongDate(date, company.locale)
	};

	if (view === 'week') {
		return {
			calendar: {
				...shared,
				view,
				week: {
					...buildWeekView(dates, input),
					days: dates.map((value) => ({
						date: value,
						label: formatShortDay(value, company.locale)
					}))
				}
			}
		};
	}

	const day = buildDayView(date, input);
	return {
		calendar: {
			...shared,
			view,
			day: {
				...day,
				slotLabels: day.slots.map((minute) => ({
					minute,
					value: `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`,
					label: formatMinutes(minute, company.locale)
				}))
			}
		}
	};
};
