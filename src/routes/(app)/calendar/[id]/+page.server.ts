import { error, fail, redirect } from '@sveltejs/kit';
import {
	completeAppointment,
	getAppointment,
	getAppointmentPlace,
	removePayment,
	setAppointmentStatus,
	updateAppointment,
	type AppointmentStatus
} from '#lib/server/appointments.ts';
import { listAuditEvents } from '#lib/server/audit.ts';
import { bookingFailure, parseBookingForm } from '#lib/server/booking-form.ts';
import { getCompany } from '#lib/server/company.ts';
import { canSeeAppointment } from '#lib/server/access.ts';
import { addFormulaNote, listFormulaNotes } from '#lib/server/clients.ts';
import { requireManager, requireMember } from '#lib/server/guards.ts';
import { listServices } from '#lib/server/services.ts';
import { listStaff } from '#lib/server/staff.ts';
import { formatInstant, formatTime, toLocal } from '#lib/server/time.ts';
import {
	appointmentNoteSchema,
	fieldErrors,
	formValues,
	paymentSchema,
	uuidSchema
} from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** Another company's appointment looks exactly like one that doesn't exist. */
function parseId(id: string): string {
	const parsed = uuidSchema.safeParse(id);
	if (!parsed.success) error(404);
	return parsed.data;
}

const actor = (user: { id: string; name: string }) => ({ id: user.id, name: user.name });

const noEvents: Awaited<ReturnType<typeof listAuditEvents>> = [];

/** The most recent formula notes shown on an appointment; the client's page has them all. */
const NOTES_SHOWN = 5;

const STATUSES: Exclude<AppointmentStatus, 'completed'>[] = ['booked', 'cancelled', 'no_show'];

/**
 * The appointment, if this member may see it. A stylist gets a 404 for anyone else's, the same
 * as for an appointment that doesn't exist.
 */
async function findVisible(locals: App.Locals, id: string) {
	const member = requireMember(locals);
	const appointment = await getAppointment(member.companyId, parseId(id));
	if (!appointment || !canSeeAppointment(member, appointment)) error(404);
	return { member, appointment };
}

/**
 * For changing an appointment: an owner or admin, or a manager of its location. Another
 * location's appointment looks like one that doesn't exist.
 */
async function requireChangeable(locals: App.Locals, id: string) {
	const member = requireManager(locals);
	const appointmentId = parseId(id);
	const place = await getAppointmentPlace(member.companyId, appointmentId);
	if (!place || !canSeeAppointment(member, place)) error(404);
	return { ...member, appointmentId };
}

export const load: PageServerLoad = async ({ params, locals, parent }) => {
	const { member, appointment: found } = await findVisible(locals, params.id);
	const { companyId } = member;
	const { company } = await parent();
	// Stylists see the visit and the client's notes, and add notes. Payments and changes are for
	// owners, admins and managers, so a stylist's page data leaves them out.
	const canEdit = member.role !== 'stylist';
	const appointment = canEdit ? found : { ...found, payment: null };

	const [services, staff, events, formulaNotes] = await Promise.all([
		canEdit ? listServices(companyId) : [],
		canEdit ? listStaff(companyId) : [],
		canEdit ? listAuditEvents(companyId, { targetId: appointment.id }) : noEvents,
		appointment.clientDeletedAt ? [] : listFormulaNotes(companyId, appointment.clientId)
	]);
	const start = toLocal(appointment.startsAt, appointment.timeZone);
	const bookedServiceIds = appointment.services.map((line) => line.serviceId);
	const clientName = `${appointment.clientFirstName} ${appointment.clientLastName}`.trim();

	return {
		canEdit,
		formulaNotes: formulaNotes.slice(0, NOTES_SHOWN),
		appointment: {
			...appointment,
			clientName,
			date: start.date,
			paymentRecordedLabel: appointment.payment
				? formatInstant(appointment.payment.recordedAt, company.locale, appointment.timeZone)
				: null,
			whenLabel: `${formatInstant(appointment.startsAt, company.locale, appointment.timeZone)} – ${formatTime(appointment.endsAt, company.locale, appointment.timeZone)}`
		},
		paymentEvents: events
			.filter(
				(event): event is typeof event & { action: 'payment_recorded' | 'payment_removed' } =>
					event.action === 'payment_recorded' || event.action === 'payment_removed'
			)
			.map((event) => ({
				id: event.id,
				action: event.action,
				actorName: event.actorName,
				amountMinor: event.details.amountMinor ?? 0,
				tipMinor: event.details.tipMinor ?? 0,
				when: formatInstant(event.createdAt, company.locale, appointment.timeZone)
			})),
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
		const { companyId, appointmentId: id } = await requireChangeable(locals, params.id);

		const { input, failure } = parseBookingForm(await request.formData());
		if (failure) return failure;

		const result = await updateAppointment(companyId, id, input);
		if (result.status !== 'saved') return bookingFailure(result);

		redirect(303, `/calendar?date=${result.date}&view=day`);
	},

	setStatus: async ({ params, request, locals }) => {
		const { companyId, appointmentId } = await requireChangeable(locals, params.id);
		const data = await request.formData();

		const status = data.get('status') as Exclude<AppointmentStatus, 'completed'>;
		if (!STATUSES.includes(status)) error(400);

		const result = await setAppointmentStatus(companyId, appointmentId, status);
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
			case 'has_payment':
				return fail(400, { statusMessage: m.appointment_reopen_paid() });
			case 'not_allowed':
				return fail(400, { statusMessage: m.appointment_invalid() });
		}
	},

	complete: async ({ params, request, locals }) => {
		const { companyId, user, appointmentId: id } = await requireChangeable(locals, params.id);
		const data = await request.formData();
		const { currency } = await getCompany(companyId);

		const parsed = paymentSchema(currency).safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, {
				paymentErrors: fieldErrors(parsed.error),
				paymentValues: formValues(data)
			});
		}

		const result = await completeAppointment(companyId, id, parsed.data, new Date(), actor(user));
		switch (result) {
			case 'ok':
				return;
			case 'not_found':
				error(404);
				break;
			case 'too_early':
				return fail(400, { statusMessage: m.appointment_too_early() });
			case 'not_allowed':
				return fail(400, { statusMessage: m.appointment_invalid() });
		}
	},

	removePayment: async ({ params, locals }) => {
		const { companyId, user, appointmentId } = await requireChangeable(locals, params.id);
		await removePayment(companyId, appointmentId, actor(user));
	},

	/** A formula note for this visit, by its stylist. Open to the stylist themselves. */
	addNote: async ({ params, request, locals }) => {
		const { member, appointment } = await findVisible(locals, params.id);
		const data = await request.formData();

		const parsed = appointmentNoteSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { noteErrors: fieldErrors(parsed.error), noteValues: formValues(data) });
		}

		const added = await addFormulaNote(member.companyId, appointment.clientId, {
			...parsed.data,
			visitDate: toLocal(appointment.startsAt, appointment.timeZone).date,
			staffId: appointment.staffId
		});
		if (!added) return fail(400, { noteMessage: m.appointment_note_failed() });
		return { noteAdded: true };
	}
};
