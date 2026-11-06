import { listClients } from '#lib/server/clients.ts';
import { requireTenant } from '#lib/server/guards.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { companyId } = requireTenant(locals);

	const query = url.searchParams.get('q') ?? '';
	const archived = url.searchParams.get('archived') === '1';
	const requested = Number(url.searchParams.get('page'));
	const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;

	return { query, archived, result: await listClients(companyId, { query, page, archived }) };
};
