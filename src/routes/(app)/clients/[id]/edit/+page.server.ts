import { error, fail, redirect } from '@sveltejs/kit';
import { getClient, updateClient } from '#lib/server/clients.ts';
import { requireManager } from '#lib/server/guards.ts';
import { clientSchema, fieldErrors, formValues, uuidSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

function parseId(id: string): string {
	const parsed = uuidSchema.safeParse(id);
	if (!parsed.success) error(404);
	return parsed.data;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const { companyId } = requireManager(locals);
	const client = await getClient(companyId, parseId(params.id));
	if (!client) error(404);
	return { client };
};

export const actions: Actions = {
	default: async ({ params, request, locals }) => {
		const { companyId } = requireManager(locals);
		const id = parseId(params.id);
		const data = await request.formData();

		const parsed = clientSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		if (!(await updateClient(companyId, id, parsed.data))) error(404);
		redirect(303, `/clients/${id}`);
	}
};
