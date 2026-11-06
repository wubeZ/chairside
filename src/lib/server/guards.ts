import { error } from '@sveltejs/kit';

type TenantLocals = Pick<App.Locals, 'user' | 'membership'>;

/** The route guard in hooks.server.ts ensures these exist for app routes; this narrows types. */
export function requireTenant(locals: TenantLocals) {
	if (!locals.user || !locals.membership) error(401);
	return { user: locals.user, ...locals.membership };
}

export function requireOwner(locals: TenantLocals) {
	const tenant = requireTenant(locals);
	if (tenant.role !== 'owner') error(403);
	return tenant;
}
