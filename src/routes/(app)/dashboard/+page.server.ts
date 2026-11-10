import { partOfDay } from '#lib/greeting.ts';
import { listLocations } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { getDashboard } from '#lib/server/reports.ts';
import { getSetupProgress } from '#lib/server/setup-progress.ts';
import { formatLongDate, formatTime, toLocal } from '#lib/server/time.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	const { companyId } = requireTenant(locals);
	const { activeLocationId, company } = await parent();

	const [dashboard, locations, setup] = await Promise.all([
		getDashboard(companyId, activeLocationId === 'all' ? null : activeLocationId),
		listLocations(companyId),
		getSetupProgress(companyId)
	]);

	// The greeting follows the location's clock. With all locations, the first one's is close enough.
	const zone =
		locations.find((location) => location.id === activeLocationId)?.timeZone ??
		locations.find((location) => location.isActive)?.timeZone ??
		'UTC';
	const now = toLocal(new Date(), zone);

	return {
		// Only shown until every step is done.
		setup: setup.complete ? null : setup.steps,
		greeting: {
			partOfDay: partOfDay(now.minutes),
			date: formatLongDate(now.date, company.locale)
		},
		dashboard: {
			...dashboard,
			next: dashboard.next.map((row) => ({
				id: row.id,
				time: formatTime(row.startsAt, company.locale, row.timeZone),
				clientName: `${row.clientFirstName} ${row.clientLastName}`.trim(),
				staffName: row.staffName,
				locationName: row.locationName
			}))
		}
	};
};
