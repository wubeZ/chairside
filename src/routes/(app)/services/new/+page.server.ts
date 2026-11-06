import { fail, redirect } from '@sveltejs/kit';
import { getCompany } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { fieldErrors, formValues, serviceSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireTenant(locals);
	const services = await listServices(companyId);
	return { categories: [...new Set(services.map((service) => service.category))] };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();
		const { currency } = await getCompany(companyId);

		const parsed = serviceSchema(currency).safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		const { price, ...rest } = parsed.data;
		await createService(companyId, { ...rest, priceMinor: price });
		redirect(303, '/services');
	}
};
