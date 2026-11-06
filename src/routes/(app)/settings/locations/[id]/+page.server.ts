import { error, fail, redirect } from '@sveltejs/kit';
import { parseOpeningHours } from '#lib/opening-hours.ts';
import { getLocation, setLocationActive, updateLocation } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { fieldErrors, formValues, locationSchema, uuidSchema } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** Another company's location looks exactly like one that doesn't exist. */
function parseId(id: string): string {
	const parsed = uuidSchema.safeParse(id);
	if (!parsed.success) error(404);
	return parsed.data;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const { companyId } = requireTenant(locals);
	const location = await getLocation(companyId, parseId(params.id));
	if (!location) error(404);
	return { location };
};

export const actions: Actions = {
	save: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const id = parseId(params.id);
		const data = await request.formData();

		const parsed = locationSchema.safeParse(Object.fromEntries(data));
		const openingHours = parseOpeningHours(data);
		if (!parsed.success || !openingHours) {
			return fail(400, {
				errors: {
					...(parsed.success ? {} : fieldErrors(parsed.error)),
					...(openingHours ? {} : { openingHours: m.error_opening_hours() })
				},
				values: formValues(data)
			});
		}

		const updated = await updateLocation(companyId, id, { ...parsed.data, openingHours });
		if (!updated) error(404);
		return { saved: true };
	},

	setActive: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const id = parseId(params.id);
		const data = await request.formData();

		const result = await setLocationActive(companyId, id, data.get('isActive') === 'true');
		if (result === 'last_active') return fail(400, { statusError: m.locations_last_active() });
		if (result === 'has_bookings') return fail(400, { statusError: m.locations_has_bookings() });

		redirect(303, '/settings/locations');
	}
};
