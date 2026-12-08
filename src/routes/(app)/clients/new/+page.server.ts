import { fail, redirect } from '@sveltejs/kit';
import { createClient, findPossibleDuplicates } from '#lib/server/clients.ts';
import { requireManager } from '#lib/server/guards.ts';
import { clientSchema, fieldErrors, formValues } from '#lib/server/validation.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const { companyId } = requireManager(locals);
		const data = await request.formData();

		const parsed = clientSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		// The owner sees possible matches once, then can add the client anyway.
		if (data.get('addAnyway') !== '1') {
			const duplicates = await findPossibleDuplicates(companyId, parsed.data);
			if (duplicates.length > 0) {
				return fail(409, {
					values: formValues(data),
					duplicates: duplicates.map((row) => ({
						id: row.id,
						name: `${row.firstName} ${row.lastName}`.trim(),
						email: row.email,
						phone: row.phone,
						archived: row.archivedAt !== null
					}))
				});
			}
		}

		const id = await createClient(companyId, parsed.data);
		redirect(303, `/clients/${id}`);
	}
};
