import { fail } from '@sveltejs/kit';
import { suggestSlug } from '#lib/booking-slug.ts';
import { requireOwner } from '#lib/server/guards.ts';
import { getBookingSettings, updateBookingSettings } from '#lib/server/online-booking.ts';
import { bookingSettingsSchema, fieldErrors, formValues } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const { companyId } = requireOwner(locals);
	const settings = await getBookingSettings(companyId);
	return {
		settings,
		suggestedSlug: settings.slug ?? suggestSlug(settings.name),
		bookingBase: `${url.origin}/book/`
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const { companyId } = requireOwner(locals);
		const data = await request.formData();

		const parsed = bookingSettingsSchema.safeParse({
			...Object.fromEntries(data),
			serviceIds: data.getAll('serviceIds'),
			staffIds: data.getAll('staffIds')
		});
		if (!parsed.success) {
			return fail(400, { errors: fieldErrors(parsed.error), values: formValues(data) });
		}

		const { slug, ...rest } = parsed.data;
		const before = await getBookingSettings(companyId);
		const result = await updateBookingSettings(companyId, { ...rest, slug: slug || null });
		if (result === 'slug_taken') {
			return fail(400, {
				errors: { slug: m.error_booking_slug_taken() } as Record<string, string>,
				values: formValues(data)
			});
		}
		// Going live gets its own message, rather than the usual "Changes saved."
		return { saved: true, wentLive: rest.enabled && !before.enabled };
	}
};
