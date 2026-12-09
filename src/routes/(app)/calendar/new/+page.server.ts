import { error, redirect } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { createAppointment } from '#lib/server/appointments.ts';
import { bookingFailure, parseBookingForm } from '#lib/server/booking-form.ts';
import { getClient } from '#lib/server/clients.ts';
import { ACTIVE_LOCATION_COOKIE, getLocation, listLocations } from '#lib/server/company.ts';
import { requireLocation } from '#lib/server/access.ts';
import { requireManager } from '#lib/server/guards.ts';
import { listServices } from '#lib/server/services.ts';
import { listStaff } from '#lib/server/staff.ts';
import { todayIn } from '#lib/server/time.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const member = requireManager(locals);
	const { companyId } = member;
	const { activeLocationId } = await parent();

	if (activeLocationId === 'all') return { booking: null };

	const location = await getLocation(companyId, activeLocationId);
	if (!location) error(404);
	requireLocation(member, location.id);

	const [services, staff] = await Promise.all([listServices(companyId), listStaff(companyId)]);

	const params = url.searchParams;
	const requestedDate = params.get('date') ?? '';
	const requestedTime = params.get('time') ?? '';
	const requestedClient = uuidSchema.safeParse(params.get('client'));
	const client = requestedClient.success ? await getClient(companyId, requestedClient.data) : null;

	return {
		booking: {
			locationId: location.id,
			locationName: location.name,
			services: services.filter((service) => service.isActive),
			stylists: staff
				.filter((person) => person.isActive && person.locationIds.includes(location.id))
				.map(({ id, name }) => ({ id, name })),
			initial: {
				client:
					client && !client.archivedAt
						? {
								id: client.id,
								name: `${client.firstName} ${client.lastName}`.trim(),
								detail: client.phone || client.email,
								allergies: client.allergies
							}
						: null,
				serviceIds: [],
				staffId: params.get('staff') ?? '',
				date: isValidDate(requestedDate) ? requestedDate : todayIn(location.timeZone),
				time: /^\d{2}:\d{2}$/.test(requestedTime) ? requestedTime : '',
				notes: ''
			}
		}
	};
};

export const actions: Actions = {
	default: async ({ request, locals, cookies }) => {
		const member = requireManager(locals);
		const { companyId } = member;
		const data = await request.formData();

		const { input, failure } = parseBookingForm(data);
		if (failure) return failure;

		const locationId = cookies.get(ACTIVE_LOCATION_COOKIE);
		const location = await resolveBookingLocation(companyId, locationId);
		if (!location) error(400);
		requireLocation(member, location);

		const result = await createAppointment(companyId, location, input);
		if (result.status !== 'saved') return bookingFailure(result);

		redirect(303, `/calendar?date=${result.date}&view=day`);
	}
};

/** The switcher's choice, or the only active location when a company has just one. */
async function resolveBookingLocation(
	companyId: string,
	cookie: string | undefined
): Promise<string | null> {
	const active = (await listLocations(companyId)).filter((location) => location.isActive);
	if (active.length === 1) return active[0]?.id ?? null;
	return active.find((location) => location.id === cookie)?.id ?? null;
}
