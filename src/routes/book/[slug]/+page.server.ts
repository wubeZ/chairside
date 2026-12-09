import { error, fail, redirect } from '@sveltejs/kit';
import { isValidDate } from '#lib/dates.ts';
import { formatMoney } from '#lib/money.ts';
import { weekHours } from '#lib/opening-hours.ts';
import {
	bookOnline,
	findBookingCompany,
	getFreeTimes,
	getPublicSalon
} from '#lib/server/online-booking.ts';
import { createRateLimit } from '#lib/server/rate-limit.ts';
import { addDays, formatLongDate, formatTime, todayIn } from '#lib/server/time.ts';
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

async function salonFor(slug: string) {
	const companyId = await findBookingCompany(slug);
	const salon = companyId ? await getPublicSalon(companyId) : null;
	return companyId && salon ? { companyId, salon } : null;
}

export const load: PageServerLoad = async ({ params, url, getClientAddress }) => {
	const found = await salonFor(params.slug);
	if (!found) error(404, m.booking_closed());
	const { companyId, salon } = found;

	const choices = readChoices(url, salon);
	const money = (minor: number) => formatMoney(minor, salon.currency, salon.locale);

	let times: { time: string; label: string }[] | null = null;
	let tooMany = false;
	if (choices.place && choices.serviceIds.length > 0 && choices.date) {
		if (lookups.take(getClientAddress())) {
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
	book: async ({ params, url, request, getClientAddress }) => {
		const found = await salonFor(params.slug);
		if (!found) error(404, m.booking_closed());
		const { companyId, salon } = found;

		if (!bookings.take(getClientAddress())) {
			return fail(429, { message: m.booking_too_many() });
		}

		const data = await request.formData();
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
		if (result.status === 'saved') redirect(303, `/book/${params.slug}/booking/${result.token}`);
		if (result.status === 'taken') {
			return fail(409, { message: m.booking_taken(), values: formValues(data) });
		}
		return fail(400, { message: m.booking_start_again() });
	}
};
