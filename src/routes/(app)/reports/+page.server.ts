import { isValidDate } from '#lib/dates.ts';
import { listLocations } from '#lib/server/company.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { getReport, revenueSeries, withStylistRatios } from '#lib/server/reports.ts';
import { addDays, formatShortDay, todayIn } from '#lib/server/time.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, parent }) => {
	const { companyId } = requireTenant(locals);
	const { activeLocationId, company } = await parent();

	const locations = (await listLocations(companyId)).filter((location) => location.isActive);
	const active = locations.find((location) => location.id === activeLocationId);
	// Presets need a "today". With several locations, the first location's is close enough.
	const today = todayIn(active?.timeZone ?? locations[0]?.timeZone ?? 'UTC');

	const presets = {
		month: { from: `${today.slice(0, 7)}-01`, to: today },
		last30: { from: addDays(today, -29), to: today },
		year: { from: `${today.slice(0, 4)}-01-01`, to: today }
	};

	const fromParam = url.searchParams.get('from') ?? '';
	const toParam = url.searchParams.get('to') ?? '';
	let from = isValidDate(fromParam) ? fromParam : presets.month.from;
	let to = isValidDate(toParam) ? toParam : presets.month.to;
	if (from > to) [from, to] = [to, from];

	const report = await getReport(companyId, {
		from,
		to,
		locationId: active && activeLocationId !== 'all' ? activeLocationId : null
	});

	const series = revenueSeries(report.revenueByDay, from, to, company.weekStart);
	const monthFormat = new Intl.DateTimeFormat(company.locale, {
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	});

	return {
		from,
		to,
		presets,
		scopeName: activeLocationId === 'all' ? null : (active?.name ?? null),
		report: {
			...report,
			byStylist: withStylistRatios(report.byStylist, report.totals.revenueMinor)
		},
		revenuePoints: series.points.map((point) => ({
			...point,
			label:
				series.granularity === 'month'
					? monthFormat.format(new Date(`${point.date}T00:00:00Z`))
					: formatShortDay(point.date, company.locale)
		}))
	};
};
