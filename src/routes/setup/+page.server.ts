import { error, fail, redirect } from '@sveltejs/kit';
import { createCompany } from '#lib/server/company.ts';
import { fieldErrors, formValues, setupSchema } from '#lib/server/validation.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, locals }) => {
		if (!locals.user) error(401);

		const data = await request.formData();
		const parsed = setupSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		await createCompany(locals.user.id, parsed.data);
		redirect(303, '/dashboard');
	}
};
