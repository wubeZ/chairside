import { ACTIVE_LOCATION_COOKIE, getCompany, listLocations } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, cookies }) => {
	const tenant = requireTenant(locals);

	const [company, allLocations] = await Promise.all([
		getCompany(tenant.companyId),
		listLocations(tenant.companyId)
	]);

	const locations = allLocations
		.filter((location) => location.isActive)
		.map(({ id, name }) => ({ id, name }));

	// A single-location company never sees "all locations". A stale cookie falls back safely.
	const selected = cookies.get(ACTIVE_LOCATION_COOKIE);
	const isValid = locations.some((location) => location.id === selected);
	const activeLocationId =
		locations.length === 1 ? (locations[0]?.id ?? 'all') : isValid ? selected! : 'all';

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
