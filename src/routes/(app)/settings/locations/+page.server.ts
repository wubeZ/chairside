import { listLocations } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireTenant(locals);
	return { allLocations: await listLocations(companyId) };
};
