import { error } from '@sveltejs/kit';
import { buildClientExport } from '#lib/server/client-privacy.ts';
import { requireOwner } from '#lib/server/guards.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	const { companyId, user } = requireOwner(locals);

	const id = uuidSchema.safeParse(params.id);
	if (!id.success) error(404);

	const data = await buildClientExport(companyId, id.data, { id: user.id, name: user.name });
	if (!data) error(404);

	return new Response(JSON.stringify(data, null, 2), {
		headers: {
			'content-type': 'application/json',
			'content-disposition': `attachment; filename="client-${id.data}.json"`,
			'cache-control': 'no-store'
		}
	});
};
