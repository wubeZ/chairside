import type { Day, OpeningHours } from '#lib/opening-hours.ts';

export type BookingWarning =
	| 'time_off'
	| 'not_at_location'
	| 'outside_staff_hours'
	| 'outside_opening'
	| 'service_not_performed';

export type WarningInput = {
	/** Local to the location. */
	start: { date: string; time: string };
	end: { date: string; time: string };
	day: Day;
	locationHours: OpeningHours;
	/** Null when the stylist isn't assigned to this location. */
	staffHours: OpeningHours | null;
	timeOff: { startDate: string; endDate: string }[];
	serviceIds: string[];
	performedServiceIds: string[];
};

function withinHours(hours: OpeningHours, input: WarningInput): boolean {
	const today = hours[input.day];
	// Finishing after midnight can't fit within a single day's hours.
	if (!today || input.start.date !== input.end.date) return false;
	return input.start.time >= today.open && input.end.time <= today.close;
}

/** Things the person booking should check. None of them prevent the booking. */
export function bookingWarnings(input: WarningInput): BookingWarning[] {
	const warnings: BookingWarning[] = [];

	const isOff = input.timeOff.some(
		(entry) => entry.startDate <= input.end.date && entry.endDate >= input.start.date
	);
	if (isOff) warnings.push('time_off');

	if (input.staffHours === null) warnings.push('not_at_location');
	else if (!withinHours(input.staffHours, input)) warnings.push('outside_staff_hours');

	if (!withinHours(input.locationHours, input)) warnings.push('outside_opening');

	if (input.serviceIds.some((id) => !input.performedServiceIds.includes(id))) {
		warnings.push('service_not_performed');
	}

	return warnings;
}
