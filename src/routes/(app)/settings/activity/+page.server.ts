import { listAuditEvents } from '#lib/server/audit.ts';
import { listLocations } from '#lib/server/company.ts';
import { requireOwner } from '#lib/server/guards.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	const { companyId } = requireOwner(locals);
	const { company } = await parent();

	// The log covers the whole company, so times are labelled with the zone they're shown in.
	const [location] = (await listLocations(companyId)).filter((row) => row.isActive);
	const format = new Intl.DateTimeFormat(company.locale, {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		timeZoneName: 'short',
		timeZone: location?.timeZone ?? 'UTC'
	});

	const events = await listAuditEvents(companyId);
	return {
		events: events.map((event) => ({
			id: event.id,
			action: event.action,
			actorName: event.actorName,
			amountMinor: event.details.amountMinor ?? 0,
			tipMinor: event.details.tipMinor ?? 0,
			memberName: event.details.memberName ?? '',
			targetId: event.targetId,
			when: format.format(event.createdAt)
		}))
	};
};
