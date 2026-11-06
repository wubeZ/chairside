import { error, fail } from '@sveltejs/kit';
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
		const data = await request.formData();

		const parsed = inviteSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) return fail(400, { errors: fieldErrors(parsed.error) });

		const { email } = parsed.data;
		try {
			const result = await inviteAdmin(companyId, user.id, email);
			if (result === 'already_member') {
				return fail(400, { errors: { email: m.team_invite_already_member() } });
			}
		} catch {
			console.error('Failed to send invitation email');
			return fail(502, { errors: { email: m.error_email_send() } });
		}

		return { invitedEmail: email };
	},

	revoke: async ({ request, locals }) => {
		const { companyId } = requireOwner(locals);
		const data = await request.formData();
		await revokeInvitation(companyId, parseId(data.get('id')));
	},

	remove: async ({ request, locals }) => {
		const { companyId } = requireOwner(locals);
		const data = await request.formData();
		await removeMember(companyId, parseId(data.get('id')));
	}
};
