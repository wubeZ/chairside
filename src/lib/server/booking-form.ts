import { fail } from '@sveltejs/kit';
import type { BookingInput, BookingResult } from '#lib/server/appointments.ts';
import type { BookingWarning } from '#lib/server/availability.ts';
import { bookingFields, bookingSchema, fieldErrors } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';

const WARNING_MESSAGES: Record<BookingWarning, () => string> = {
	time_off: () => m.warning_time_off(),
	not_at_location: () => m.warning_not_at_location(),
	outside_staff_hours: () => m.warning_outside_staff_hours(),
	outside_opening: () => m.warning_outside_opening(),
	service_not_performed: () => m.warning_service_not_performed()
};

/** Validates the booking form, or returns the failure to send back to the page. */
export function parseBookingForm(data: FormData) {
	const parsed = bookingSchema.safeParse(bookingFields(data));
	if (!parsed.success) {
		return { failure: fail(400, { errors: fieldErrors(parsed.error) }) };
	}

	const { clientMode, clientId, newFirstName, newLastName, newPhone, confirmed, ...rest } =
		parsed.data;

	const input: BookingInput = {
		...rest,
		client:
			clientMode === 'new'
				? { firstName: newFirstName, lastName: newLastName, phone: newPhone }
				: { id: clientId },
		confirmed: confirmed === '1'
	};
	return { input };
}

/** Turns any result other than `saved` into a failure the form can show. */
export function bookingFailure(result: Exclude<BookingResult, { status: 'saved' }>) {
	switch (result.status) {
		case 'warnings':
			return fail(400, {
				warnings: result.warnings.map((warning) => WARNING_MESSAGES[warning]())
			});
		case 'conflict':
			return fail(409, { message: m.appointment_conflict() });
		case 'time_gap':
			return fail(400, { errors: { time: m.appointment_time_gap() } as Record<string, string> });
		case 'invalid':
			return fail(400, { message: m.appointment_invalid() });
	}
}
