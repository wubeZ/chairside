import { error } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { minorToInput } from '#lib/money.ts';
import { getCompany, getLocation } from '#lib/server/company.ts';
import { csvResponse, toCsv } from '#lib/server/csv.ts';
import { activeScope } from '#lib/server/access.ts';
import { requireManager } from '#lib/server/guards.ts';
import { listCompletedVisits } from '#lib/server/reports.ts';
import { formatTime } from '#lib/server/time.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import { methodList } from '#lib/payments.ts';
import { m } from '#lib/paraglide/messages.js';
import type { RequestHandler } from './$types';

/** Every completed visit in the report's period and location, for working on in a spreadsheet. */
export const GET: RequestHandler = async ({ locals, url }) => {
	const member = requireManager(locals);
	const { companyId } = member;

	const from = url.searchParams.get('from') ?? '';
	const to = url.searchParams.get('to') ?? '';
	if (!isValidDate(from) || !isValidDate(to) || from > to) error(400);

	const requested = url.searchParams.get('location') ?? 'all';
	if (requested !== 'all') {
		const parsed = uuidSchema.safeParse(requested);
		if (!parsed.success || !(await getLocation(companyId, parsed.data))) error(404);
	}
	// "all" for owners and admins; a manager only gets one of their own locations.
	const locationId = activeScope(member, requested);

	const company = await getCompany(companyId);
	const visits = await listCompletedVisits(companyId, { from, to, locationId });
	const money = (minor: number | null) =>
		minor === null ? '' : minorToInput(minor, company.currency);

	const csv = toCsv(
		[
			m.csv_date(),
			m.csv_time(),
			m.csv_location(),
			m.csv_stylist(),
			m.csv_client(),
			m.csv_services(),
			m.csv_booked_price(),
			m.csv_paid(),
			m.csv_tip(),
			m.csv_method(),
			m.csv_currency()
		],
		visits.map((visit) => [
			visit.date,
			formatTime(visit.startsAt, company.locale, visit.timeZone),
			visit.locationName,
			visit.staffName,
			`${visit.clientFirstName} ${visit.clientLastName}`.trim(),
			visit.services.join(', '),
			money(visit.bookedMinor),
			money(visit.paidMinor),
			money(visit.tipMinor),
			visit.methods ? methodList(visit.methods, company.locale) : '',
			company.currency
		])
	);

	return csvResponse(`visits-${from}-to-${to}.csv`, csv);
};
