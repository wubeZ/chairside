import { fail, redirect } from '@sveltejs/kit';
import { requireManager } from '#lib/server/guards.ts';
import { createStaff } from '#lib/server/staff.ts';
import { fieldErrors, formValues, staffSchema } from '#lib/server/validation.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const { companyId } = requireManager(locals);
		const data = await request.formData();

		const parsed = staffSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		// Continue on their page, to set services, locations and hours.
		const id = await createStaff(companyId, parsed.data);
		redirect(303, `/staff/${id}`);
	}
};
