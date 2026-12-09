import { error, json } from '@sveltejs/kit';
import { requireLocation } from '#lib/server/access.ts';
import { suggestFreeTimes } from '#lib/server/booking-free-times.ts';
import { getCompany } from '#lib/server/company.ts';
import { requireManager } from '#lib/server/guards.ts';
import { freeTimeQuerySchema } from '#lib/server/validation.ts';
import type { RequestHandler } from './$types';

/** A stylist's free times on one day, for the booking form to suggest. */
export const GET: RequestHandler = async ({ locals, url }) => {
	const member = requireManager(locals);
	const params = url.searchParams;
	const parsed = freeTimeQuerySchema.safeParse({
		locationId: params.get('location'),
		staffId: params.get('staff'),
		date: params.get('date'),
		serviceIds: params.getAll('service'),
		excludeId: params.get('exclude') || undefined
	});
	if (!parsed.success) error(400);
	requireLocation(member, parsed.data.locationId);

	const { locale } = await getCompany(member.companyId);
	return json(await suggestFreeTimes(member.companyId, parsed.data, locale));
};
