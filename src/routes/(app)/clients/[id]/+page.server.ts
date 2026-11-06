import { error, fail } from '@sveltejs/kit';
import {
	addFormulaNote,
	deleteFormulaNote,
	getClient,
	listFormulaNotes,
	setClientArchived
} from '#lib/server/clients.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { listStaff } from '#lib/server/staff.ts';
import { fieldErrors, formValues, formulaNoteSchema, uuidSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

/** Another company's client looks exactly like one that doesn't exist. */
function parseId(id: string): string {
	const parsed = uuidSchema.safeParse(id);
	if (!parsed.success) error(404);
	return parsed.data;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const { companyId } = requireTenant(locals);
	const id = parseId(params.id);

	const client = await getClient(companyId, id);
	if (!client) error(404);

	const [notes, staff] = await Promise.all([listFormulaNotes(companyId, id), listStaff(companyId)]);

	return {
		client,
		notes,
		stylists: staff.filter((person) => person.isActive).map(({ id, name }) => ({ id, name }))
	};
};

export const actions: Actions = {
	addNote: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		const parsed = formulaNoteSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		if (!(await addFormulaNote(companyId, parseId(params.id), parsed.data))) error(400);
	},

	deleteNote: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();
		const noteId = uuidSchema.safeParse(data.get('id'));
		if (!noteId.success) error(400);

		await deleteFormulaNote(companyId, parseId(params.id), noteId.data);
	},

	setArchived: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		const changed = await setClientArchived(
			companyId,
			parseId(params.id),
			data.get('archived') === 'true'
		);
		if (!changed) error(404);
	}
};
