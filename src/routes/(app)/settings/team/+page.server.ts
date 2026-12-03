import { error, fail } from '@sveltejs/kit';
import { refuseInDemo } from '#lib/server/demo.ts';
import { requireOwner, requireTenant } from '#lib/server/guards.ts';
import {
	inviteAdmin,
	listMembers,
	listPendingInvitations,
	removeMember,
	revokeInvitation
} from '#lib/server/team.ts';
import { fieldErrors, inviteSchema, uuidSchema } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

function parseId(value: FormDataEntryValue | null): string {
	const parsed = uuidSchema.safeParse(value);
	if (!parsed.success) error(400);
	return parsed.data;
}

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireTenant(locals);
	const [members, invitations] = await Promise.all([
		listMembers(companyId),
		listPendingInvitations(companyId)
	]);
	return { members, invitations };
};

export const actions: Actions = {
	invite: async ({ request, locals }) => {
		const { companyId, user } = requireOwner(locals);
		const refused = refuseInDemo();
		if (refused) return refused;
		const data = await request.formData();

		const parsed = inviteSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) return fail(400, { errors: fieldErrors(parsed.error) });

		const { email } = parsed.data;
		const result = await inviteAdmin(companyId, user.id, email);
		if (result.status === 'already_member') {
			return fail(400, { errors: { email: m.team_invite_already_member() } });
		}

		return { invitedEmail: email, inviteLink: result.link, emailed: result.emailed };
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
	}
};
