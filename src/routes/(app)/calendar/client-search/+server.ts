import { json } from '@sveltejs/kit';
import { listClients } from '#lib/server/clients.ts';
import { requireManager } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

const MAX_RESULTS = 10;

export const GET: RequestHandler = async ({ locals, url }) => {
	const { companyId } = requireManager(locals);
	const query = url.searchParams.get('q')?.trim() ?? '';
	if (!query) return json([]);

	const { rows } = await listClients(companyId, { query });
	return json(
		rows.slice(0, MAX_RESULTS).map((client) => ({
			id: client.id,
			name: `${client.firstName} ${client.lastName}`.trim(),
			detail: client.phone || client.email,
			allergies: client.allergies
		}))
	);
};
