import { error, fail } from '@sveltejs/kit';
import { parseOpeningHours } from '#lib/opening-hours.ts';
import { listLocations } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { listServices } from '#lib/server/services.ts';
import {
	addStaffToLocation,
	addTimeOff,
	getStaffDetail,
	removeStaffFromLocation,
	removeTimeOff,
	setStaffActive,
	setStaffServices,
	updateStaff,
	updateStaffHours
} from '#lib/server/staff.ts';
import {
	fieldErrors,
	formValues,
	staffSchema,
	timeOffSchema,
	uuidSchema
} from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** Another company's staff member looks exactly like one that doesn't exist. */
function parseId(id: string): string {
	const parsed = uuidSchema.safeParse(id);
	if (!parsed.success) error(404);
	return parsed.data;
}

function parseFormId(value: FormDataEntryValue | null): string {
	const parsed = uuidSchema.safeParse(value);
	if (!parsed.success) error(400);
	return parsed.data;
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const { companyId } = requireTenant(locals);
	const detail = await getStaffDetail(companyId, parseId(params.id));
	if (!detail) error(404);

	const [allLocations, services] = await Promise.all([
		listLocations(companyId),
		listServices(companyId)
	]);
	return { ...detail, allLocations, services };
};

export const actions: Actions = {
	saveProfile: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const id = parseId(params.id);
		const data = await request.formData();

		const parsed = staffSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, {
				section: 'profile',
				errors: fieldErrors(parsed.error),
				values: formValues(data)
			});
		}

		if (!(await updateStaff(companyId, id, parsed.data))) error(404);
		return { section: 'profile', saved: true };
	},

	setActive: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		const result = await setStaffActive(
			companyId,
			parseId(params.id),
			data.get('isActive') === 'true'
		);
		if (result === 'not_found') error(404);
		if (result === 'has_bookings') {
			return fail(400, { section: 'status', statusError: m.staff_has_bookings() });
		}
	},

	saveServices: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();
		const serviceIds = data.getAll('serviceId').map(parseFormId);

		// Only fails for an unknown staff member or a service from outside this company.
		if (!(await setStaffServices(companyId, parseId(params.id), serviceIds))) error(400);
		return { section: 'services', saved: true };
	},

	addLocation: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();
		const locationId = parseFormId(data.get('locationId'));

		if (!(await addStaffToLocation(companyId, parseId(params.id), locationId))) error(400);
	},

	saveHours: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();
		const locationId = parseFormId(data.get('locationId'));

		const hours = parseOpeningHours(data);
		if (!hours) {
			return fail(400, { section: 'hours', locationId, hoursError: m.error_opening_hours() });
		}

		if (!(await updateStaffHours(companyId, parseId(params.id), locationId, hours))) error(400);
		return { section: 'hours', locationId, saved: true };
	},

	removeLocation: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		await removeStaffFromLocation(
			companyId,
			parseId(params.id),
			parseFormId(data.get('locationId'))
		);
	},

	addTimeOff: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		const parsed = timeOffSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, {
				section: 'timeOff',
				errors: fieldErrors(parsed.error),
				values: formValues(data)
			});
		}

		if (!(await addTimeOff(companyId, parseId(params.id), parsed.data))) error(404);
	},

	removeTimeOff: async ({ params, request, locals }) => {
		const { companyId } = requireTenant(locals);
		const data = await request.formData();

		await removeTimeOff(companyId, parseId(params.id), parseFormId(data.get('id')));
	}
};
