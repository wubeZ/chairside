import { fail, redirect } from '@sveltejs/kit';
import { getMembership } from '#lib/server/company.ts';
import { acceptInvitation, emailHasAccount, findInvitation } from '#lib/server/team.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const invitation = await findInvitation(params.token);
	if (!invitation) return { state: 'invalid' as const };

	const { email, companyName, role, locationNames } = invitation;
	const details = { email, companyName, role, locationNames };

	if (locals.user) {
		if (locals.user.email !== email) {
			return { state: 'wrong_account' as const, ...details, current: locals.user.email };
		}
		if (await getMembership(locals.user.id)) {
			return { state: 'already_member' as const, ...details };
		}
		return { state: 'accept' as const, ...details };
	}

	if (await emailHasAccount(email)) return { state: 'sign_in' as const, ...details };
	return { state: 'sign_up' as const, ...details };
};

export const actions: Actions = {
	accept: async ({ params, locals }) => {
		if (!locals.user) redirect(303, '/login');

		const result = await acceptInvitation(params.token, locals.user);

		if (result === 'accepted') redirect(303, '/dashboard');
		return fail(400, {
			message: result === 'already_member' ? m.invite_already_member() : m.invite_invalid()
		});
	}
};
