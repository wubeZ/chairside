import { error } from '@sveltejs/kit';

type TenantLocals = Pick<App.Locals, 'user' | 'membership'>;

/**
 * Anyone in the company, stylists included. Only the routes a stylist may use call this, and
 * they limit what a stylist sees themselves. The route guard in hooks.server.ts ensures a user
 * and membership exist for app routes; this narrows types.
 */
export function requireMember(locals: TenantLocals) {
	if (!locals.user || !locals.membership) error(401);
	return { user: locals.user, ...locals.membership };
}

/**
 * An owner, admin or manager. Pages that call this must also keep a manager to their own
 * locations, with the checks in access.ts.
 */
export function requireManager(locals: TenantLocals) {
	const member = requireMember(locals);
	if (member.role === 'stylist') error(403);
	return { ...member, role: member.role };
}

/**
 * An owner or admin, who can see and change everything in their company. Managers and stylists
 * are refused, so a route or action is closed to them unless it uses a wider guard instead.
 */
export function requireAdmin(locals: TenantLocals) {
	const member = requireMember(locals);
	if (member.role !== 'owner' && member.role !== 'admin') error(403);
	return { ...member, role: member.role };
}

export function requireOwner(locals: TenantLocals) {
	const tenant = requireAdmin(locals);
	if (tenant.role !== 'owner') error(403);
	return tenant;
}
