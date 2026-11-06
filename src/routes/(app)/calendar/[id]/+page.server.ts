import { error, fail, redirect } from '@sveltejs/kit';
import {
	getAppointment,
	setAppointmentStatus,
	updateAppointment,
	type AppointmentStatus
} from '#lib/server/appointments.ts';
import { bookingFailure, parseBookingForm } from '#lib/server/booking-form.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { listServices } from '#lib/server/services.ts';
import { listStaff } from '#lib/server/staff.ts';
import { formatInstant, formatTime, toLocal } from '#lib/server/time.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** Another company's appointment looks exactly like one that doesn't exist. */
function parseId(id: string): string {
	const parsed = uuidSchema.safeParse(id);
	if (!parsed.success) error(404);
	return parsed.data;
}

const STATUSES: AppointmentStatus[] = ['booked', 'completed', 'cancelled', 'no_show'];

export const load: PageServerLoad = async ({ params, locals, parent }) => {
	const { companyId } = requireTenant(locals);
	const { company } = await parent();

	const appointment = await getAppointment(companyId, parseId(params.id));
	if (!appointment) error(404);

	const [services, staff] = await Promise.all([listServices(companyId), listStaff(companyId)]);
	const start = toLocal(appointment.startsAt, appointment.timeZone);
	const bookedServiceIds = appointment.services.map((line) => line.serviceId);
	const clientName = `${appointment.clientFirstName} ${appointment.clientLastName}`.trim();

	return {
		appointment: {
			...appointment,
			clientName,
			date: start.date,
			whenLabel: `${formatInstant(appointment.startsAt, company.locale, appointment.timeZone)} – ${formatTime(appointment.endsAt, company.locale, appointment.timeZone)}`
		},
		// Whatever is already on the appointment stays available, even if since deactivated.
		services: services
			.filter((service) => service.isActive || bookedServiceIds.includes(service.id))
			.map((service) => {
				const captured = appointment.services.find((line) => line.serviceId === service.id);
				return {
					...service,
					priceMinor: captured?.priceMinor ?? service.priceMinor,
					durationMinutes: captured?.durationMinutes ?? service.durationMinutes
				};
			}),
		stylists: staff
			.filter(
				(person) =>
					person.id === appointment.staffId ||
					(person.isActive && person.locationIds.includes(appointment.locationId))
			)
			.map(({ id, name }) => ({ id, name })),
		initial: {
			client: {
				id: appointment.clientId,
				name: clientName,
				detail: '',
				allergies: appointment.clientAllergies
			},
			serviceIds: bookedServiceIds,
			staffId: appointment.staffId,
			date: start.date,
			time: start.time,
			notes: appointment.notes
		}
	};
};

export const actions: Actions = {
	save: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const id = parseId(params.id);

		const { input, failure } = parseBookingForm(await request.formData());
		if (failure) return failure;

		const result = await updateAppointment(companyId, id, input);
		if (result.status !== 'saved') return bookingFailure(result);

		redirect(303, `/calendar?date=${result.date}&view=day`);
	},

	setStatus: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		const status = data.get('status') as AppointmentStatus;
		if (!STATUSES.includes(status)) error(400);

		const result = await setAppointmentStatus(companyId, parseId(params.id), status);
		switch (result) {
			case 'ok':
				return;
			case 'not_found':
				error(404);
				break;
			case 'too_early':
				return fail(400, { statusMessage: m.appointment_too_early() });
			case 'conflict':
				return fail(409, { statusMessage: m.appointment_conflict() });
			case 'not_allowed':
				return fail(400, { statusMessage: m.appointment_invalid() });
		}
	}
};
