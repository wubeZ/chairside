import { error, fail } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { getAppointmentPlace, getCalendarData, moveAppointment } from '#lib/server/appointments.ts';
import { bookingFailure } from '#lib/server/booking-form.ts';
import { buildDayView, buildWeekView } from '#lib/server/calendar.ts';
import { getLocation } from '#lib/server/company.ts';
import { canSeeAppointment, requireLocation } from '#lib/server/access.ts';
import { requireManager, requireMember } from '#lib/server/guards.ts';
import {
	addDays,
	dayBounds,
	formatLongDate,
	formatMinutes,
	formatShortDay,
	todayIn,
	weekDates
} from '#lib/server/time.ts';
import { moveSchema } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const member = requireMember(locals);
	const { companyId, role, staffId } = member;
	const { activeLocationId, company } = await parent();
	// Stylists see only their own column, and can't book or move appointments.
	const canEdit = role !== 'stylist';

	if (activeLocationId === 'all') return { calendar: null, canEdit };

	const location = await getLocation(companyId, activeLocationId);
	if (!location) error(404);
	requireLocation(member, location.id);

	const zone = location.timeZone;
	const today = todayIn(zone);
	const requested = url.searchParams.get('date') ?? '';
	const date = isValidDate(requested) ? requested : today;
	const view = url.searchParams.get('view') === 'week' ? ('week' as const) : ('day' as const);

	const dates = view === 'week' ? weekDates(date, company.weekStart) : [date];
	const firstDate = dates[0] as string;
	const lastDate = dates.at(-1) as string;

	const data = await getCalendarData(
		companyId,
		location.id,
		{
			start: dayBounds(firstDate, zone).start,
			end: dayBounds(lastDate, zone).end,
			firstDate,
			lastDate
		},
		canEdit ? null : staffId
	);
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
			canEdit,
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
		canEdit,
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

export const actions: Actions = {
	/** Dragging an appointment on the day view. Keyboard users move it with the edit form. */
	move: async ({ request, locals }) => {
		const member = requireManager(locals);
		const { companyId } = member;
		const parsed = moveSchema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { message: m.appointment_invalid() });

		const { id, ...move } = parsed.data;
		const place = await getAppointmentPlace(companyId, id);
		if (!place || !canSeeAppointment(member, place)) error(404);
		const result = await moveAppointment(companyId, id, move);
		if (result.status === 'saved') return { moved: true };
		return bookingFailure(result);
	}
};
