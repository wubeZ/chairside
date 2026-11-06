import { error, fail, redirect } from '@sveltejs/kit';
import { getCompany } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { getService, listServices, setServiceActive, updateService } from '#lib/server/services.ts';
import { fieldErrors, formValues, serviceSchema, uuidSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

/** Another company's service looks exactly like one that doesn't exist. */
function parseId(id: string): string {
	const parsed = uuidSchema.safeParse(id);
	if (!parsed.success) error(404);
	return parsed.data;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const { companyId } = requireTenant(locals);
	const service = await getService(companyId, parseId(params.id));
	if (!service) error(404);

	const services = await listServices(companyId);
	return { service, categories: [...new Set(services.map((row) => row.category))] };
};

export const actions: Actions = {
	save: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const id = parseId(params.id);
		const data = await request.formData();
		const { currency } = await getCompany(companyId);

		const parsed = serviceSchema(currency).safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		const { price, ...rest } = parsed.data;
		const updated = await updateService(companyId, id, { ...rest, priceMinor: price });
		if (!updated) error(404);
		return { saved: true };
	},

	setActive: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		const changed = await setServiceActive(
			companyId,
			parseId(params.id),
			data.get('isActive') === 'true'
		);
		if (!changed) error(404);
		redirect(303, '/services');
	}
};
