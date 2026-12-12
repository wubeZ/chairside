import { error, fail, redirect } from '@sveltejs/kit';
import { canUseLocation, requireLocation } from '#lib/server/access.ts';
import { listLocations } from '#lib/server/company.ts';
import { requireManager } from '#lib/server/guards.ts';
import { listServices } from '#lib/server/services.ts';
import { addStaffMember } from '#lib/server/staff.ts';
import { fieldErrors, formValues, staffSchema, uuidSchema } from '#lib/server/validation.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const member = requireManager(locals);
	const [locations, services] = await Promise.all([
		listLocations(member.companyId),
		listServices(member.companyId)
	]);
	return {
		// A manager adds people only at the locations they run.
		locations: locations
			.filter((row) => row.isActive && canUseLocation(member, row.id))
			.map(({ id, name }) => ({ id, name })),
		services: services
			.filter((row) => row.isActive)
			.map(({ id, name, category }) => ({ id, name, category }))
	};
};

function parseIds(values: FormDataEntryValue[]): string[] {
	return values.map((value) => {
		const parsed = uuidSchema.safeParse(value);
		if (!parsed.success) error(400);
		return parsed.data;
	});
}

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const member = requireManager(locals);
		const data = await request.formData();
		const locationIds = parseIds(data.getAll('locationId'));
		const serviceIds = parseIds(data.getAll('serviceId'));
		for (const id of locationIds) requireLocation(member, id);

		const parsed = staffSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, {
				errors: fieldErrors(parsed.error),
				values: formValues(data),
				locationIds,
				serviceIds
			});
		}

		// Fails only for a location or service that was removed while the form was open.
		const id = await addStaffMember(member.companyId, parsed.data, { locationIds, serviceIds });
		if (!id) error(400);
		// Their page says whether they can be booked yet, and lets the hours be adjusted.
		redirect(303, `/staff/${id}?added`);
	}
};
