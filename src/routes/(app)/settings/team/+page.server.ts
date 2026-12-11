import { error, fail } from '@sveltejs/kit';
import { listLocations } from '#lib/server/company.ts';
import { refuseInDemo } from '#lib/server/demo.ts';
import { requireOwner, requireAdmin } from '#lib/server/guards.ts';
import {
	invite,
	listMembers,
	listPendingInvitations,
	listStaffWithoutLogin,
	setManagerLocations,
	removeMember,
	resetTwoFactor,
	revokeInvitation
} from '#lib/server/team.ts';
import {
	fieldErrors,
	formValues,
	type FieldErrors,
	inviteSchema,
	locationIdsSchema,
	uuidSchema
} from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

function parseId(value: FormDataEntryValue | null): string {
	const parsed = uuidSchema.safeParse(value);
	if (!parsed.success) error(400);
	return parsed.data;
}

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireAdmin(locals);
	const [members, invitations, stylists, locations] = await Promise.all([
		listMembers(companyId),
		listPendingInvitations(companyId),
		listStaffWithoutLogin(companyId),
		listLocations(companyId)
	]);
	return {
		members,
		invitations,
		stylists,
		locations: locations
			.filter((location) => location.isActive)
			.map(({ id, name }) => ({ id, name }))
	};
};

export const actions: Actions = {
	invite: async ({ request, locals }) => {
		const { companyId, user } = requireOwner(locals);
		const refused = refuseInDemo();
		if (refused) return refused;
		const data = await request.formData();

		const parsed = inviteSchema.safeParse({
			...Object.fromEntries(data),
			locationIds: data.getAll('locationId')
		});
		if (!parsed.success) {
			return fail(400, {
				errors: fieldErrors(parsed.error),
				values: formValues(data),
				checked: data.getAll('locationId').map(String)
			});
		}

		const { email } = parsed.data;
		const result = await invite(companyId, user.id, parsed.data);
		if (result.status !== 'created') {
			const errors: FieldErrors =
				result.status === 'already_member'
					? { email: m.team_invite_already_member() }
					: result.status === 'staff_unavailable'
						? { staffId: m.team_invite_staff_taken() }
						: { locationIds: m.error_invite_locations() };
			return fail(400, {
				errors,
				values: formValues(data),
				checked: data.getAll('locationId').map(String)
			});
		}

		return { invitedEmail: email, inviteLink: result.link, emailed: result.emailed };
	},

	/** Changes the locations a manager runs. */
	setLocations: async ({ request, locals }) => {
		const { companyId } = requireOwner(locals);
		const refused = refuseInDemo();
		if (refused) return refused;
		const data = await request.formData();
		const membershipId = parseId(data.get('id'));

		const locations = locationIdsSchema.safeParse(data.getAll('locationId'));
		if (!locations.success) {
			return fail(400, { locationsFor: membershipId, locationsError: m.error_invite_locations() });
		}
		if (!(await setManagerLocations(companyId, membershipId, locations.data))) error(400);
		return { locationsSaved: true };
	},

	revoke: async ({ request, locals }) => {
		const { companyId } = requireOwner(locals);
		const refused = refuseInDemo();
		if (refused) return refused;
		const data = await request.formData();
		await revokeInvitation(companyId, parseId(data.get('id')));
	},

	remove: async ({ request, locals }) => {
		const { companyId } = requireOwner(locals);
		const refused = refuseInDemo();
		if (refused) return refused;
		const data = await request.formData();
		await removeMember(companyId, parseId(data.get('id')));
	},

	/** For a team member who lost their authenticator app and their backup codes. */
	resetTwoFactor: async ({ request, locals }) => {
		const { companyId, user } = requireOwner(locals);
		const refused = refuseInDemo();
		if (refused) return refused;
		const data = await request.formData();
		const reset = await resetTwoFactor(companyId, user, parseId(data.get('id')));
		if (!reset) error(400);
		return { twoFactorResetFor: reset.name };
	}
};
