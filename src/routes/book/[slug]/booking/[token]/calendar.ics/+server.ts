import { error } from '@sveltejs/kit';
import { downloadableEntry } from '#lib/server/calendar-entries.ts';
import { findBookingCompany, getOnlineBooking } from '#lib/server/online-booking.ts';
import { clientKey, createRateLimit } from '#lib/server/rate-limit.ts';
import { m } from '#lib/paraglide/messages.js';
import type { RequestHandler } from './$types';

// The same private link as the booking page, so it gets the same limit on guessing.
const attempts = createRateLimit({ max: 30, windowMs: 10 * 60_000 });

/** The booking as a calendar file, for Apple Calendar, Outlook and other calendar apps. */
export const GET: RequestHandler = async ({ params, getClientAddress }) => {
	if (!attempts.take(clientKey(getClientAddress()))) error(429, m.booking_too_many());
	const companyId = await findBookingCompany(params.slug);
	const booking = companyId ? await getOnlineBooking(companyId, params.token) : null;
	if (!companyId || !booking || booking.status !== 'booked') error(404, m.booking_not_found());

	const entry = await downloadableEntry(companyId, booking.id);
	if (!entry) error(404, m.booking_not_found());

	return new Response(entry.file, {
		headers: {
			'Content-Type': 'text/calendar; charset=utf-8',
			'Content-Disposition': 'attachment; filename="appointment.ics"',
			'Cache-Control': 'private, no-store'
		}
	});
};
