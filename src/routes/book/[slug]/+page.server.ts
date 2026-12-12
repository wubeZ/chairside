import { error, fail, redirect } from '@sveltejs/kit';
import { BOOKING_TRAP_FIELD } from '#lib/booking-options.ts';
import { isValidDate } from '#lib/dates.ts';
import { formatMoney } from '#lib/money.ts';
import { weekHours } from '#lib/opening-hours.ts';
import { ORIGIN } from '$app/env/private';
import { bookingInvite, markEntryAdded } from '#lib/server/calendar-entries.ts';
import { canSendEmail, sendEmail } from '#lib/server/email.ts';
import { logHeldBack, releaseEmail, takeEmail } from '#lib/server/email-limits.ts';
import {
	bookOnline,
	findBookingCompany,
	getBookingSettings,
	getFreeTimes,
	getOnlineBooking,
	getPublicSalon
} from '#lib/server/online-booking.ts';
import { clientKey, createRateLimit } from '#lib/server/rate-limit.ts';
import { addDays, formatLongDate, formatTime, toLocal, todayIn } from '#lib/server/time.ts';
import {
	fieldErrors,
	formValues,
	publicBookingSchema,
	uuidSchema
} from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

// Looking up times is cheap but unauthenticated; booking creates records, so it's stricter.
const lookups = createRateLimit({ max: 120, windowMs: 60_000 });
const bookings = createRateLimit({ max: 5, windowMs: 10 * 60_000 });

const isId = (value: string | null): value is string => uuidSchema.safeParse(value).success;

/** The choices in the address, keeping only ones this salon offers online. */
function readChoices(url: URL, salon: NonNullable<Awaited<ReturnType<typeof getPublicSalon>>>) {
	const requestedLocation = url.searchParams.get('location');
	const place =
		salon.locations.find((row) => row.id === requestedLocation) ??
		(salon.locations.length === 1 ? salon.locations[0] : undefined);

	const serviceIds = url.searchParams
		.getAll('service')
		.filter((id) => salon.services.some((row) => row.id === id));

	const stylist = url.searchParams.get('stylist');
	const staffId =
		place &&
		isId(stylist) &&
		salon.stylists.some((row) => row.id === stylist && row.locationId === place.id)
			? stylist
			: null;

	const today = place ? todayIn(place.timeZone) : null;
	const requestedDate = url.searchParams.get('date') ?? '';
	const date =
		today && isValidDate(requestedDate) && requestedDate >= today ? requestedDate : today;

	return { place, serviceIds, staffId, date, time: url.searchParams.get('time') };
}

/**
 * Emails the client their booking, with the private link for seeing or cancelling it. The
 * booking stands even if the email fails, because the confirmation page shows the same link.
 * The address comes from a public form, so it counts against the daily email limits.
 */
async function emailConfirmation(
	companyId: string,
	salon: { name: string; locale: string },
	to: string,
	slug: string,
	token: string
) {
	if (!canSendEmail()) return;
	let taken: string | null = null;
	try {
		taken = await takeEmail(companyId, to);
		if (!taken) {
			logHeldBack(companyId, 1, 'booking confirmations');
			return;
		}
		const booking = await getOnlineBooking(companyId, token);
		if (!booking) return;
		const where = [booking.locationName, booking.address].filter(Boolean).join(', ');
		const invite = await bookingInvite(companyId, booking.id);
		await sendEmail({
			to,
			subject: m.email_booking_subject({ salon: salon.name }),
			text: m.email_booking_body({
				salon: salon.name,
				services: booking.serviceNames.join(', '),
				date: formatLongDate(toLocal(booking.startsAt, booking.timeZone).date, salon.locale),
				time: formatTime(booking.startsAt, salon.locale, booking.timeZone),
				stylist: booking.staffName,
				where,
				url: `${ORIGIN}/book/${slug}/booking/${token}`
			}),
			calendar: invite?.calendar
		});
		// From here the client has a calendar entry, so the salon's changes update it.
		if (invite) await markEntryAdded(companyId, booking.id, invite.version);
	} catch {
		console.error('Failed to send booking confirmation email');
		if (taken) await releaseEmail(companyId, taken).catch(() => undefined);
	}
}

/**
 * The salon at this address while it takes bookings. Its owner also sees it before that, as a
 * preview that can't take bookings, once the address is saved.
 */
async function salonFor(slug: string, locals: App.Locals) {
	let companyId = await findBookingCompany(slug);
	let preview = false;
	const member = locals.membership;
	if (!companyId && member?.role === 'owner') {
		const settings = await getBookingSettings(member.companyId);
		if (settings.slug === slug) {
			companyId = member.companyId;
			preview = true;
		}
	}
	const salon = companyId ? await getPublicSalon(companyId) : null;
	return companyId && salon ? { companyId, salon, preview } : null;
}

export const load: PageServerLoad = async ({ params, url, getClientAddress, locals }) => {
	const found = await salonFor(params.slug, locals);
	if (!found) error(404, m.booking_closed());
	const { companyId, salon, preview } = found;

	const choices = readChoices(url, salon);
	const money = (minor: number) => formatMoney(minor, salon.currency, salon.locale);

	let times: { time: string; label: string }[] | null = null;
	let tooMany = false;
	if (choices.place && choices.serviceIds.length > 0 && choices.date) {
		if (lookups.take(clientKey(getClientAddress()))) {
			const zone = choices.place.timeZone;
			const result = await getFreeTimes(companyId, {
				locationId: choices.place.id,
				serviceIds: choices.serviceIds,
				staffId: choices.staffId,
				date: choices.date
			});
			times = result.times.map((row) => ({
				time: row.time,
				label: formatTime(row.startsAt, salon.locale, zone)
			}));
		} else {
			tooMany = true;
		}
	}

	const chosenServices = salon.services.filter((row) => choices.serviceIds.includes(row.id));
	const chosenTime = times?.find((row) => row.time === choices.time) ?? null;

	return {
		preview,
		salonName: salon.name,
		currency: salon.currency,
		locale: salon.locale,
		cancelCutoffHours: salon.cancelCutoffHours,
		locations: salon.locations.map(({ id, name, address }) => ({ id, name, address })),
		// Hours and phone for the chosen location, so clients can check before booking or call.
		place: choices.place
			? {
					name: choices.place.name,
					phone: choices.place.phone,
					hours: weekHours(choices.place.openingHours, salon.locale)
				}
			: null,
		services: salon.services.map((row) => ({
			id: row.id,
			name: row.name,
			category: row.category,
			durationMinutes: row.durationMinutes,
			priceMinor: row.priceMinor,
			price: money(row.priceMinor)
		})),
		stylists: salon.stylists
			.filter((row) => row.locationId === choices.place?.id)
			.map(({ id, name }) => ({ id, name })),
		choices: {
			locationId: choices.place?.id ?? null,
			serviceIds: choices.serviceIds,
			staffId: choices.staffId,
			date: choices.date,
			dateLabel: choices.date ? formatLongDate(choices.date, salon.locale) : null,
			today: choices.place ? todayIn(choices.place.timeZone) : null,
			previousDay: choices.date ? addDays(choices.date, -1) : null,
			nextDay: choices.date ? addDays(choices.date, 1) : null
		},
		times,
		tooMany,
		chosen: chosenTime
			? {
					time: chosenTime.time,
					label: chosenTime.label,
					services: chosenServices.map((row) => row.name),
					durationMinutes: chosenServices.reduce((total, row) => total + row.durationMinutes, 0),
					total: money(chosenServices.reduce((total, row) => total + row.priceMinor, 0)),
					stylist: salon.stylists.find((row) => row.id === choices.staffId)?.name ?? null
				}
			: null
	};
};

export const actions: Actions = {
	book: async ({ params, url, request, getClientAddress, locals }) => {
		const found = await salonFor(params.slug, locals);
		if (!found) error(404, m.booking_closed());
		const { companyId, salon } = found;
		if (found.preview) return fail(400, { message: m.booking_preview_no_booking() });

		if (!bookings.take(clientKey(getClientAddress()))) {
			return fail(429, { message: m.booking_too_many() });
		}

		const data = await request.formData();
		if (data.get(BOOKING_TRAP_FIELD)) return fail(400, { message: m.booking_start_again() });
		const parsed = publicBookingSchema.safeParse(Object.fromEntries(data));
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		const choices = readChoices(url, salon);
		if (!choices.place || choices.serviceIds.length === 0 || !choices.date || !choices.time) {
			return fail(400, { message: m.booking_start_again() });
		}

		const result = await bookOnline(companyId, {
			locationId: choices.place.id,
			serviceIds: choices.serviceIds,
			staffId: choices.staffId,
			date: choices.date,
			time: choices.time,
			...parsed.data
		});
		if (result.status === 'saved') {
			await emailConfirmation(companyId, salon, parsed.data.email, params.slug, result.token);
			redirect(303, `/book/${params.slug}/booking/${result.token}`);
		}
		if (result.status === 'busy') {
			return fail(429, { message: m.booking_busy(), values: formValues(data) });
		}
		if (result.status === 'taken') {
			return fail(409, { message: m.booking_taken(), values: formValues(data) });
		}
		return fail(400, { message: m.booking_start_again() });
	}
};
