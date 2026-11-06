import { fail, redirect } from '@sveltejs/kit';
import { parseOpeningHours } from '#lib/opening-hours.ts';
import { createLocation, listLocations } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { fieldErrors, formValues, locationSchema } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireTenant(locals);
	const [first] = await listLocations(companyId);
	// Most new branches share a time zone with the existing ones.
	return { defaultTimeZone: first?.timeZone ?? 'UTC' };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const { companyId } = requireTenant(locals);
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

		await createLocation(companyId, { ...parsed.data, openingHours });
		redirect(303, '/settings/locations');
	}
};
