import { error, redirect } from '@sveltejs/kit';
import { listMemberLocations } from '#lib/server/access.ts';
import { ACTIVE_LOCATION_COOKIE } from '#lib/server/company.ts';
import { requireMember } from '#lib/server/guards.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import type { RequestHandler } from './$types';

/** Only same-site paths, so this can't be used to redirect someone to another website. */
function safeReturnPath(value: FormDataEntryValue | null): string {
	if (typeof value === 'string' && /^\/(?![/\\])/.test(value)) return value;
	return '/dashboard';
}

export const POST: RequestHandler = async ({ request, locals, cookies }) => {
	const member = requireMember(locals);
	const data = await request.formData();
	const submitted = data.get('locationId');
	let locationId = 'all';

	// "All locations" is for owners and admins; managers and stylists pick one of their own.
	const canSeeAll = member.role === 'owner' || member.role === 'admin';
	if (submitted !== 'all' || !canSeeAll) {
		const parsed = uuidSchema.safeParse(submitted);
		const allowed = parsed.success ? await listMemberLocations(member) : [];
		const location = allowed.find((row) => row.id === parsed.data);
		if (!location) error(400);
		locationId = location.id;
	}

	cookies.set(ACTIVE_LOCATION_COOKIE, locationId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 365
	});

	redirect(303, safeReturnPath(data.get('returnTo')));
};
