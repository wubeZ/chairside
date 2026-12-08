import { error, fail, redirect } from '@sveltejs/kit';
import { getClientSummary, listClientAppointments } from '#lib/server/appointments.ts';
import {
	addFormulaNote,
	deleteFormulaNote,
	getClient,
	listFormulaNotes,
	setClientArchived,
	updateFormulaNote
} from '#lib/server/clients.ts';
import { deleteClientData } from '#lib/server/client-privacy.ts';
import { requireManager, requireOwner } from '#lib/server/guards.ts';
import { m } from '#lib/paraglide/messages.js';
import { listStaff } from '#lib/server/staff.ts';
import { formatInstant, toLocal } from '#lib/server/time.ts';
import { fieldErrors, formValues, formulaNoteSchema, uuidSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

/** Another company's client looks exactly like one that doesn't exist. */
function parseId(id: string): string {
	const parsed = uuidSchema.safeParse(id);
	if (!parsed.success) error(404);
	return parsed.data;
}

export const load: PageServerLoad = async ({ params, locals, parent, url }) => {
	const { companyId } = requireManager(locals);
	const id = parseId(params.id);

	const client = await getClient(companyId, id);
	if (!client) error(404);

	const { company } = await parent();
	const [notes, staff, appointments, summary] = await Promise.all([
		listFormulaNotes(companyId, id),
		listStaff(companyId),
		listClientAppointments(companyId, id),
		getClientSummary(companyId, id)
	]);

	// ?edit=<note id> opens that note as a form, which also works without JavaScript.
	const editing = url.searchParams.get('edit');

	return {
		client,
		notes,
		summary: {
			visits: summary.visits,
			spentMinor: summary.spentMinor,
			// The local date at the visit's location; the page formats it.
			lastVisitDate: summary.last
				? toLocal(summary.last.startsAt, summary.last.timeZone).date
				: null,
			next: summary.next
				? {
						id: summary.next.id,
						when: formatInstant(summary.next.startsAt, company.locale, summary.next.timeZone),
						staffName: summary.next.staffName
					}
				: null
		},
		editingNoteId: notes.some((note) => note.id === editing) ? editing : null,
		appointments: appointments.map((appointment) => ({
			id: appointment.id,
			status: appointment.status,
			when: formatInstant(appointment.startsAt, company.locale, appointment.timeZone),
			locationName: appointment.locationName,
			staffName: appointment.staffName,
			serviceNames: appointment.services.map((line) => line.name).join(', '),
			totalMinor: appointment.totalMinor,
			paidMinor: appointment.paidMinor,
			tipMinor: appointment.tipMinor,
			paidMethods: appointment.paidMethods
		})),
		stylists: staff.filter((person) => person.isActive).map(({ id, name }) => ({ id, name }))
	};
};

export const actions: Actions = {
	addNote: async ({ params, request, locals }) => {
		const { companyId } = requireManager(locals);
		const data = await request.formData();

		const parsed = formulaNoteSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		if (!(await addFormulaNote(companyId, parseId(params.id), parsed.data))) error(400);
	},

	updateNote: async ({ params, request, locals }) => {
		const { companyId } = requireManager(locals);
		const clientId = parseId(params.id);
		const data = await request.formData();
		const noteId = uuidSchema.safeParse(data.get('id'));
		if (!noteId.success) error(400);

		const parsed = formulaNoteSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, {
				editNoteId: noteId.data,
				editErrors: fieldErrors(parsed.error),
				editValues: formValues(data)
			});
		}

		if (!(await updateFormulaNote(companyId, clientId, noteId.data, parsed.data))) error(404);
		redirect(303, `/clients/${clientId}#note-${noteId.data}`);
	},

	deleteNote: async ({ params, request, locals }) => {
		const { companyId } = requireManager(locals);
		const data = await request.formData();
		const noteId = uuidSchema.safeParse(data.get('id'));
		if (!noteId.success) error(400);

		await deleteFormulaNote(companyId, parseId(params.id), noteId.data);
	},

	deleteClient: async ({ params, request, locals }) => {
		const { companyId, user } = requireOwner(locals);
		const id = parseId(params.id);
		const data = await request.formData();

		const client = await getClient(companyId, id);
		if (!client) error(404);

		const name = `${client.firstName} ${client.lastName}`.trim();
		if (String(data.get('confirmName') ?? '').trim() !== name) {
			return fail(400, { deleteError: m.client_delete_name_mismatch() });
		}

		const result = await deleteClientData(companyId, id, { id: user.id, name: user.name });
		if (result === 'not_found') error(404);
		if (result === 'has_bookings')
			return fail(400, { deleteError: m.client_delete_has_bookings() });

		redirect(303, '/clients');
	},

	setArchived: async ({ params, request, locals }) => {
		const { companyId } = requireManager(locals);
		const data = await request.formData();

		const changed = await setClientArchived(
			companyId,
			parseId(params.id),
			data.get('archived') === 'true'
		);
		if (!changed) error(404);
	}
};
