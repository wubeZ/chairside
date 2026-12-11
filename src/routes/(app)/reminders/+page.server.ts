import { error } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { getCompany, listLocations } from '#lib/server/company.ts';
import { canSendEmail } from '#lib/server/email.ts';
import { activeScope, canSeeAppointment } from '#lib/server/access.ts';
import { getAppointmentPlace } from '#lib/server/appointments.ts';
import { requireManager } from '#lib/server/guards.ts';
import { listReminders, setReminderSent } from '#lib/server/reminders.ts';
import { addDays, formatLongDate, formatTime, todayIn } from '#lib/server/time.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const member = requireManager(locals);
	const { companyId } = member;
	const { activeLocationId, company } = await parent();
	const scope = activeScope(member, activeLocationId);

	const locations = (await listLocations(companyId)).filter((location) => location.isActive);
	const active = locations.find((location) => location.id === scope);
	// "Tomorrow" by the selected location's clock, or the first location's when showing all.
	const today = todayIn(active?.timeZone ?? locations[0]?.timeZone ?? 'UTC');

	const requested = url.searchParams.get('date') ?? '';
	const date = isValidDate(requested) ? requested : addDays(today, 1);

	const [rows, settings] = await Promise.all([
		listReminders(companyId, date, active ? active.id : null),
		getCompany(companyId)
	]);
	const dateLabel = formatLongDate(date, company.locale);

	return {
		date,
		emailsReminders: settings.reminderEmailHours !== null && canSendEmail(),
		showLocation: !active && locations.length > 1,
		reminders: rows.map((row) => {
			const time = formatTime(row.startsAt, company.locale, row.timeZone);
			return {
				id: row.id,
				time,
				sent: row.reminderSentAt !== null,
				emailed: row.reminderEmailedAt !== null,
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
		const member = requireManager(locals);
		const { companyId } = member;
		const data = await request.formData();
		const id = appointmentId(data);
		const place = await getAppointmentPlace(companyId, id);
		if (!place || !canSeeAppointment(member, place)) error(404);
		if (!(await setReminderSent(companyId, id, data.get('sent') === 'true'))) {
			error(404);
		}
	}
};
