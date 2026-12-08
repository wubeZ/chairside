import { listMemberLocations } from '#lib/server/access.ts';
import { ACTIVE_LOCATION_COOKIE, getCompany } from '#lib/server/company.ts';
import { requireMember } from '#lib/server/guards.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, cookies }) => {
	const tenant = requireMember(locals);

	const [company, memberLocations] = await Promise.all([
		getCompany(tenant.companyId),
		listMemberLocations(tenant)
	]);

	const locations = memberLocations.map(({ id, name }) => ({ id, name }));

	// A single-location company never sees "all locations". A stale cookie falls back safely.
	// Stylists don't get "all locations" either: their calendar is one location at a time.
	const selected = cookies.get(ACTIVE_LOCATION_COOKIE);
	const isValid = locations.some((location) => location.id === selected);
	const activeLocationId = isValid
		? selected!
		: locations.length === 1 || tenant.role === 'stylist'
			? (locations[0]?.id ?? 'all')
			: 'all';

	return {
		user: { id: tenant.user.id, name: tenant.user.name, email: tenant.user.email },
		role: tenant.role,
		company: {
			name: company.name,
			currency: company.currency,
			locale: company.locale,
			weekStart: company.weekStart
		},
		locations,
		activeLocationId
	};
};
