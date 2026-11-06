import { fail, redirect } from '@sveltejs/kit';
import { createClient } from '#lib/server/clients.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { clientSchema, fieldErrors, formValues } from '#lib/server/validation.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		const parsed = clientSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		const id = await createClient(companyId, parsed.data);
		redirect(303, `/clients/${id}`);
	}
};
