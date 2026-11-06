import { error, redirect } from '@sveltejs/kit';
import { ACTIVE_LOCATION_COOKIE, getLocation } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import type { RequestHandler } from './$types';

/** Only same-site paths, so this can't be used to redirect someone to another website. */
function safeReturnPath(value: FormDataEntryValue | null): string {
	if (typeof value === 'string' && /^\/(?![/\\])/.test(value)) return value;
	return '/dashboard';
}

export const POST: RequestHandler = async ({ request, locals, cookies }) => {
	const { companyId } = requireTenant(locals);
	const data = await request.formData();
	const submitted = data.get('locationId');
	let locationId = 'all';

	if (submitted !== 'all') {
		const parsed = uuidSchema.safeParse(submitted);
		const location = parsed.success ? await getLocation(companyId, parsed.data) : null;
		if (!location?.isActive) error(400);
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
