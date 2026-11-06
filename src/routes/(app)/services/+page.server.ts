import { requireTenant } from '#lib/server/guards.ts';
import { listServices } from '#lib/server/services.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const { companyId } = requireTenant(locals);
	return { services: await listServices(companyId) };
};
