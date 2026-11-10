import { error } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { minorToInput } from '#lib/money.ts';
import { getCompany, getLocation } from '#lib/server/company.ts';
import { csvResponse, toCsv } from '#lib/server/csv.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { listCompletedVisits } from '#lib/server/reports.ts';
import { formatTime } from '#lib/server/time.ts';
import { uuidSchema } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { RequestHandler } from './$types';

/** Every completed visit in the report's period and location, for working on in a spreadsheet. */
export const GET: RequestHandler = async ({ locals, url }) => {
	const { companyId } = requireTenant(locals);

	const from = url.searchParams.get('from') ?? '';
	const to = url.searchParams.get('to') ?? '';
	if (!isValidDate(from) || !isValidDate(to) || from > to) error(400);

	const requested = url.searchParams.get('location') ?? 'all';
	let locationId: string | null = null;
	if (requested !== 'all') {
		const parsed = uuidSchema.safeParse(requested);
		if (!parsed.success || !(await getLocation(companyId, parsed.data))) error(404);
		locationId = parsed.data;
	}

	const company = await getCompany(companyId);
	const visits = await listCompletedVisits(companyId, { from, to, locationId });
	const money = (minor: number | null) =>
		minor === null ? '' : minorToInput(minor, company.currency);
	const methods: Record<string, () => string> = {
		cash: () => m.payment_method_cash(),
		card: () => m.payment_method_card(),
		other: () => m.payment_method_other()
	};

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
			visit.method ? (methods[visit.method]?.() ?? '') : '',
			company.currency
		])
	);

	return csvResponse(`visits-${from}-to-${to}.csv`, csv);
};
