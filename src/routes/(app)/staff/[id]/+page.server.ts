import { error, fail } from '@sveltejs/kit';
import { parseOpeningHours } from '#lib/opening-hours.ts';
import { listLocations } from '#lib/server/company.ts';
import { canManageStaff, canUseLocation, requireLocation } from '#lib/server/access.ts';
import { requireAdmin, requireManager } from '#lib/server/guards.ts';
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

/**
 * An owner or admin, or a manager of a location this staff member works at. Anyone else's staff
 * member looks like one that doesn't exist.
 */
async function requireStaffAccess(locals: App.Locals, id: string) {
	const member = requireManager(locals);
	const staffId = parseId(id);
	const detail = await getStaffDetail(member.companyId, staffId);
	if (
		!detail ||
		!canManageStaff(
			member,
			detail.hours.map((row) => row.locationId)
		)
	)
		error(404);
	return { member, staffId, companyId: member.companyId, detail };
}

export const load: PageServerLoad = async ({ params, locals }) => {
	const { member, companyId, detail } = await requireStaffAccess(locals, params.id);

	const [allLocations, services] = await Promise.all([
		listLocations(companyId),
		listServices(companyId)
	]);
	return {
		...detail,
		// A manager sees and changes hours only at their own locations.
		hours: detail.hours.filter((row) => canUseLocation(member, row.locationId)),
		allLocations: allLocations.filter((location) => canUseLocation(member, location.id)),
		services,
		// Deactivating takes someone off every location, so it's for owners and admins.
		canDeactivate: member.role !== 'manager'
	};
};

export const actions: Actions = {
	saveProfile: async ({ params, request, locals }) => {
		const { companyId, staffId: id } = await requireStaffAccess(locals, params.id);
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
		const { companyId } = requireAdmin(locals);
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
		const { companyId, staffId } = await requireStaffAccess(locals, params.id);
		const data = await request.formData();
		const serviceIds = data.getAll('serviceId').map(parseFormId);

		// Only fails for an unknown staff member or a service from outside this company.
		if (!(await setStaffServices(companyId, staffId, serviceIds))) error(400);
		return { section: 'services', saved: true };
	},

	addLocation: async ({ params, request, locals }) => {
		const { member, companyId, staffId } = await requireStaffAccess(locals, params.id);
		const data = await request.formData();
		const locationId = parseFormId(data.get('locationId'));
		requireLocation(member, locationId);

		if (!(await addStaffToLocation(companyId, staffId, locationId))) error(400);
	},

	saveHours: async ({ params, request, locals }) => {
		const { member, companyId, staffId } = await requireStaffAccess(locals, params.id);
		const data = await request.formData();
		const locationId = parseFormId(data.get('locationId'));
		requireLocation(member, locationId);

		const hours = parseOpeningHours(data);
		if (!hours) {
			return fail(400, { section: 'hours', locationId, hoursError: m.error_opening_hours() });
		}

		if (!(await updateStaffHours(companyId, staffId, locationId, hours))) error(400);
		return { section: 'hours', locationId, saved: true };
	},

	removeLocation: async ({ params, request, locals }) => {
		const { member, companyId, staffId } = await requireStaffAccess(locals, params.id);
		const data = await request.formData();
		const locationId = parseFormId(data.get('locationId'));
		requireLocation(member, locationId);

		await removeStaffFromLocation(companyId, staffId, locationId);
	},

	addTimeOff: async ({ params, request, locals }) => {
		const { companyId, staffId } = await requireStaffAccess(locals, params.id);
		const data = await request.formData();

		const parsed = timeOffSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, {
				section: 'timeOff',
				errors: fieldErrors(parsed.error),
				values: formValues(data)
			});
		}

		if (!(await addTimeOff(companyId, staffId, parsed.data))) error(404);
	},

	removeTimeOff: async ({ params, request, locals }) => {
		const { companyId, staffId } = await requireStaffAccess(locals, params.id);
		const data = await request.formData();

		await removeTimeOff(companyId, staffId, parseFormId(data.get('id')));
	}
};
