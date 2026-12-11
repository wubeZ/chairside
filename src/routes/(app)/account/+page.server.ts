import { fail } from '@sveltejs/kit';
import { DEMO_MODE } from '$app/env/private';
import { auth } from '#lib/server/auth.ts';
import { refuseInDemo } from '#lib/server/demo.ts';
import { requireMember } from '#lib/server/guards.ts';
import { fieldErrors, formValues, profileSchema } from '#lib/server/validation.ts';
import { describeDevice } from '#lib/user-agent.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, request, parent }) => {
	const { user } = requireMember(locals);
	const { company } = await parent();

	// Demo visitors share one account, so its sessions would show other visitors' devices.
	const sessions = DEMO_MODE ? [] : await auth.api.listSessions({ headers: request.headers });
	const format = new Intl.DateTimeFormat(company.locale, {
		dateStyle: 'medium',
		timeStyle: 'short'
	});

	// Session tokens never leave the server. The page only needs to know which one is this one.
	return {
		twoFactorEnabled: user.twoFactorEnabled ?? false,
		sessions: sessions
			.toSorted((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
			.map((session) => ({
				id: session.id,
				current: session.token === locals.session?.token,
				device: describeDevice(session.userAgent),
				lastActive: format.format(session.updatedAt)
			}))
	};
};

export const actions: Actions = {
	saveProfile: async ({ request, locals }) => {
		requireMember(locals);
		const refused = refuseInDemo();
		if (refused) return refused;
		const data = await request.formData();

		const parsed = profileSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		await auth.api.updateUser({ body: { name: parsed.data.name }, headers: request.headers });
		return { saved: true };
	},

	signOutOthers: async ({ request, locals }) => {
		requireMember(locals);
		const refused = refuseInDemo();
		if (refused) return refused;
		await auth.api.revokeOtherSessions({ headers: request.headers });
		return { signedOutOthers: true };
	}
};
