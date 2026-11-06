import { requireTenant } from '#lib/server/guards.ts';
import { getDashboard } from '#lib/server/reports.ts';
import { formatTime } from '#lib/server/time.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	const { companyId } = requireTenant(locals);
	const { activeLocationId, company } = await parent();

	const dashboard = await getDashboard(
		companyId,
		activeLocationId === 'all' ? null : activeLocationId
	);

	return {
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
