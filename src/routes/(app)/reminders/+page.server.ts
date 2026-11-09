import { error } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { listLocations } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { listReminders, setReminderSent } from '#lib/server/reminders.ts';
import { addDays, formatLongDate, formatTime, todayIn } from '#lib/server/time.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const { companyId } = requireTenant(locals);
	const { activeLocationId, company } = await parent();

	const locations = (await listLocations(companyId)).filter((location) => location.isActive);
	const active = locations.find((location) => location.id === activeLocationId);
	// "Tomorrow" by the selected location's clock, or the first location's when showing all.
	const today = todayIn(active?.timeZone ?? locations[0]?.timeZone ?? 'UTC');

	const requested = url.searchParams.get('date') ?? '';
	const date = isValidDate(requested) ? requested : addDays(today, 1);

	const rows = await listReminders(companyId, date, active ? active.id : null);
	const dateLabel = formatLongDate(date, company.locale);

	return {
		date,
		showLocation: !active && locations.length > 1,
		reminders: rows.map((row) => {
			const time = formatTime(row.startsAt, company.locale, row.timeZone);
			return {
				id: row.id,
				time,
				sent: row.reminderSentAt !== null,
				clientId: row.clientId,
				clientName: `${row.clientFirstName} ${row.clientLastName}`.trim(),
				firstName: row.clientFirstName,
				phone: row.clientPhone,
				staffName: row.staffName,
				locationName: row.locationName,
				dateLabel
			};
		})
	};
};

function appointmentId(data: FormData): string {
	const parsed = uuidSchema.safeParse(data.get('id'));
	if (!parsed.success) error(400);
	return parsed.data;
}

export const actions: Actions = {
	markSent: async ({ request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();
		if (!(await setReminderSent(companyId, appointmentId(data), data.get('sent') === 'true'))) {
			error(404);
		}
	}
};
