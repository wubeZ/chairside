import { error } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { getDaySheet } from '#lib/server/appointments.ts';
import { getLocation } from '#lib/server/company.ts';
import { activeScope } from '#lib/server/access.ts';
import { requireManager } from '#lib/server/guards.ts';
import { dayBounds, formatLongDate, formatTime, todayIn } from '#lib/server/time.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const member = requireManager(locals);
	const { companyId } = member;
	const { activeLocationId, company } = await parent();

	const scope = activeScope(member, activeLocationId);
	if (!scope) return { sheet: null };

	const location = await getLocation(companyId, scope);
	if (!location) error(404);

	const zone = location.timeZone;
	const requested = url.searchParams.get('date') ?? '';
	const date = isValidDate(requested) ? requested : todayIn(zone);
	const time = (instant: Date) => formatTime(instant, company.locale, zone);

	const stylists = await getDaySheet(companyId, location.id, dayBounds(date, zone));

	return {
		sheet: {
			date,
			locationName: location.name,
			heading: formatLongDate(date, company.locale),
			stylists: stylists.map((stylist) => ({
				id: stylist.id,
				name: stylist.name,
				appointments: stylist.appointments.map((row) => ({
					id: row.id,
					time: `${time(row.startsAt)} – ${time(row.endsAt)}`,
					status: row.status,
					client: `${row.clientFirstName} ${row.clientLastName}`.trim(),
					phone: row.clientPhone,
					allergies: row.clientAllergies,
					services: row.services.map((line) => line.name).join(', '),
					notes: row.notes
				}))
			}))
		}
	};
};
