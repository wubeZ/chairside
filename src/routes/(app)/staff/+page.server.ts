import { canManageStaff } from '#lib/server/access.ts';
import { requireManager } from '#lib/server/guards.ts';
import { listStaff } from '#lib/server/staff.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const member = requireManager(locals);
	const staff = await listStaff(member.companyId);
	// A manager sees the people at their locations, and anyone not placed anywhere yet.
	return { staff: staff.filter((person) => canManageStaff(member, person.locationIds)) };
};
