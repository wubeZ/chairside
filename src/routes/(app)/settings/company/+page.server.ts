import { fail } from '@sveltejs/kit';
import { isCurrencyLocked, updateCompany } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { companySchema, fieldErrors, formValues } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireTenant(locals);
	return { currencyLocked: await isCurrencyLocked(companyId) };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		const parsed = companySchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		const updated = await updateCompany(companyId, parsed.data);
		if (!updated) {
			return fail(400, {
				errors: { currency: m.company_currency_locked() } as Record<string, string>,
				values: formValues(data)
			});
		}
		return { saved: true };
	}
};
