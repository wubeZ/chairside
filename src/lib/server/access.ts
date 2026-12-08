import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { listLocations } from '#lib/server/company.ts';
import { staffLocationHours } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { m } from '#lib/paraglide/messages.js';

export type Member = {
	companyId: string;
	role: 'owner' | 'admin' | 'stylist' | 'manager';
	staffId: string | null;
	locationIds: string[] | null;
};

/** Whether a member may work with a location's calendar, staff hours and reports. */
export const canUseLocation = (member: Member, locationId: string) =>
	member.role !== 'manager' || (member.locationIds ?? []).includes(locationId);

/** A location outside a manager's own looks exactly like one that doesn't exist. */
export function requireLocation(member: Member, locationId: string) {
	if (!canUseLocation(member, locationId)) error(404);
}

/**
 * The active locations a member can pick from: every one for owners and admins, the ones a
 * manager runs, and the ones a stylist works at.
 */
export async function listMemberLocations(member: Member) {
	const locations = (await listLocations(member.companyId)).filter((row) => row.isActive);
	if (member.role === 'manager') return locations.filter((row) => canUseLocation(member, row.id));
	if (member.role !== 'stylist' || !member.staffId) return locations;

	const staffId = member.staffId;
	const assigned = await withTenant(member.companyId, (tx) =>
		tx
			.select({ locationId: staffLocationHours.locationId })
			.from(staffLocationHours)
			.where(eq(staffLocationHours.staffId, staffId))
	);
	const ids = new Set(assigned.map((row) => row.locationId));
	return locations.filter((row) => ids.has(row.id));
}

/**
 * Owners and admins see every appointment, a manager those at their locations, and a stylist
 * only their own.
 */
export function canSeeAppointment(member: Member, found: { staffId: string; locationId: string }) {
	if (member.role === 'stylist') return member.staffId === found.staffId;
	return canUseLocation(member, found.locationId);
}

/**
 * Whether a manager may open a staff member: someone who works at one of their locations, or
 * at none yet, such as a stylist they've just added.
 */
export const canManageStaff = (member: Member, staffLocationIds: string[]) =>
	member.role !== 'manager' ||
	staffLocationIds.length === 0 ||
	staffLocationIds.some((id) => canUseLocation(member, id));

/**
 * The location a page shows, from the location switcher: null for all of them. Only owners and
 * admins can see all locations, so a manager always gets one of their own.
 */
export function activeScope(member: Member, activeLocationId: string): string | null {
	if (activeLocationId === 'all') {
		if (member.role === 'manager') error(403, m.manager_no_locations());
		return null;
	}
	requireLocation(member, activeLocationId);
	return activeLocationId;
}
