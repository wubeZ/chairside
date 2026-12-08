import { listLocations } from '#lib/server/company.ts';
import { requireAdmin } from '#lib/server/guards.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireAdmin(locals);
	return { allLocations: await listLocations(companyId) };
};
