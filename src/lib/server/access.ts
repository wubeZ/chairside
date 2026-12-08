import { eq } from 'drizzle-orm';
import { listLocations } from '#lib/server/company.ts';
import { staffLocationHours } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';

export type Member = {
	companyId: string;
	role: 'owner' | 'admin' | 'stylist';
	staffId: string | null;
};

/**
 * The active locations a member can pick from: every one for owners and admins, and for a
 * stylist only those they work at.
 */
export async function listMemberLocations(member: Member) {
	const locations = (await listLocations(member.companyId)).filter((row) => row.isActive);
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

/** Owners and admins see every appointment; a stylist sees only their own. */
export const canSeeAppointment = (member: Member, appointmentStaffId: string) =>
	member.role !== 'stylist' || member.staffId === appointmentStaffId;
