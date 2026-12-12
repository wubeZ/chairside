import { partOfDay } from '#lib/greeting.ts';
import { listLocations } from '#lib/server/company.ts';
import { activeScope } from '#lib/server/access.ts';
import { requireManager } from '#lib/server/guards.ts';
import { getDashboard } from '#lib/server/reports.ts';
import { getSetupProgress } from '#lib/server/setup-progress.ts';
import { formatLongDate, formatShortDay, formatTime, toLocal } from '#lib/server/time.ts';
import type { PageServerLoad } from './$types';

/** Set once the owner has seen that setup is finished, so the message shows only once. */
const SETUP_DONE_COOKIE = 'setup-done-seen';

export const load: PageServerLoad = async ({ locals, parent, cookies }) => {
	const member = requireManager(locals);
	const { companyId } = member;
	const { activeLocationId, company } = await parent();
	const scope = activeScope(member, activeLocationId);

	const instant = new Date();
	const [dashboard, locations, setup] = await Promise.all([
		getDashboard(companyId, scope, instant),
		listLocations(companyId),
		// Setting up services, staff and locations is for owners and admins.
		member.role === 'manager'
			? null
			: getSetupProgress(companyId, { online: member.role === 'owner' })
	]);

	// The greeting follows the location's clock. With all locations, the first one's is close enough.
	const zone =
		locations.find((location) => location.id === activeLocationId)?.timeZone ??
		locations.find((location) => location.isActive)?.timeZone ??
		'UTC';
	const now = toLocal(instant, zone);
	// The "now" line goes before the first appointment that isn't over yet.
	const firstNotOver = dashboard.today.findIndex((row) => row.endsAt > instant);

	// The checklist goes once every step is done, with a word to say so the first time.
	const setupDone = Boolean(setup?.complete) && !cookies.get(SETUP_DONE_COOKIE);
	if (setupDone) {
		cookies.set(SETUP_DONE_COOKIE, '1', { path: '/', maxAge: 60 * 60 * 24 * 365 });
	}

	return {
		// Only shown until every step is done.
		setup: !setup || setup.complete ? null : setup.steps,
		setupDone,
		greeting: {
			partOfDay: partOfDay(now.minutes),
			date: formatLongDate(now.date, company.locale)
		},
		dashboard: {
			...dashboard,
			nowIndex: firstNotOver === -1 ? dashboard.today.length : firstNotOver,
			comingUp: dashboard.comingUp.map((row) => ({
				id: row.id,
				online: row.source === 'online',
				day: formatShortDay(toLocal(row.startsAt, row.timeZone).date, company.locale),
				time: formatTime(row.startsAt, company.locale, row.timeZone),
				clientName: `${row.clientFirstName} ${row.clientLastName}`.trim(),
				serviceNames: row.serviceNames,
				staffName: row.staffName,
				staffColor: row.staffColor,
				locationName: row.locationName
			})),
			today: dashboard.today.map((row) => ({
				id: row.id,
				status: row.status,
				online: row.source === 'online',
				isOver: row.endsAt <= instant,
				time: formatTime(row.startsAt, company.locale, row.timeZone),
				clientName: `${row.clientFirstName} ${row.clientLastName}`.trim(),
				hasAllergies: row.clientHasAllergies,
				serviceNames: row.serviceNames,
				staffName: row.staffName,
				staffColor: row.staffColor,
				locationName: row.locationName
			}))
		}
	};
};
