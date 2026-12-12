import { error, fail } from '@sveltejs/kit';
import {
	cancelOnlineBooking,
	findBookingCompany,
	getOnlineBooking,
	getPublicSalon
} from '#lib/server/online-booking.ts';
import { googleCalendarLink } from '#lib/server/calendar-file.ts';
import { downloadableEntry } from '#lib/server/calendar-entries.ts';
import { canSendEmail } from '#lib/server/email.ts';
import { clientKey, createRateLimit } from '#lib/server/rate-limit.ts';
import { formatLongDate, formatTime, toLocal } from '#lib/server/time.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

// Guessing links is hopeless with a 192-bit secret, but there's no reason to allow it fast.
const attempts = createRateLimit({ max: 30, windowMs: 10 * 60_000 });

export const load: PageServerLoad = async ({ params, url, getClientAddress }) => {
	if (!attempts.take(clientKey(getClientAddress()))) error(429, m.booking_too_many());
	const companyId = await findBookingCompany(params.slug);
	const booking = companyId ? await getOnlineBooking(companyId, params.token) : null;
	const salon = companyId ? await getPublicSalon(companyId) : null;
	if (!companyId || !booking || !salon) error(404, m.booking_not_found());
	const entry = booking.status === 'booked' ? await downloadableEntry(companyId, booking.id) : null;

	return {
		salonName: salon.name,
		bookingUrl: `/book/${params.slug}`,
		booking: {
			status: booking.status,
			date: formatLongDate(toLocal(booking.startsAt, booking.timeZone).date, salon.locale),
			time: formatTime(booking.startsAt, salon.locale, booking.timeZone),
			locationName: booking.locationName,
			address: booking.address,
			staffName: booking.staffName,
			services: booking.serviceNames,
			canCancel: booking.canCancel
		},
		cutoffHours: salon.cancelCutoffHours,
		calendar: entry && {
			google: googleCalendarLink(entry.event),
			file: `${url.pathname}/calendar.ics`
		},
		// The booking form emails this page's link when email is set up.
		emailed: canSendEmail()
	};
};

export const actions: Actions = {
	cancel: async ({ params, getClientAddress }) => {
		if (!attempts.take(clientKey(getClientAddress())))
			return fail(429, { message: m.booking_too_many() });
		const companyId = await findBookingCompany(params.slug);
		if (!companyId) error(404, m.booking_not_found());

		const result = await cancelOnlineBooking(companyId, params.token);
		if (result === 'not_found') error(404, m.booking_not_found());
		if (result === 'too_late') return fail(400, { message: m.booking_too_late() });
		return { cancelled: true };
	}
};
