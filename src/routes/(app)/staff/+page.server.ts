import { requireTenant } from '#lib/server/guards.ts';
import { listStaff } from '#lib/server/staff.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireTenant(locals);
	return { staff: await listStaff(companyId) };
};
