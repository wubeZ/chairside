import type { OpeningHours } from '#lib/opening-hours.ts';
import type { AppointmentStatus } from '#lib/server/appointments.ts';
import { dayOfWeek, formatMinutesRange, formatTime, toLocal } from '#lib/server/time.ts';
import { isPartDay, offMinutesOn, type TimeOff } from '#lib/time-off.ts';

/** Shown when nothing on the day says otherwise, such as a closed location. */
const DEFAULT_START = 9 * 60;
const DEFAULT_END = 18 * 60;
const MINUTES_PER_DAY = 24 * 60;
const SLOT_MINUTES = 30;

type SourceAppointment = {
	id: string;
	staffId: string;
	staffName: string;
	staffColor: number;
	startsAt: Date;
	endsAt: Date;
	/** End plus buffer. Missing means no buffer. */
	blockedUntil?: Date;
	status: AppointmentStatus;
	/** Missing means staff booked it. */
	source?: 'staff' | 'online';
	clientFirstName: string;
	clientLastName: string;
	/** Missing means none recorded. */
	clientHasAllergies?: boolean;
	services: { name: string }[];
};

type SourceStaff = {
	id: string;
	name: string;
	isActive: boolean;
	colorIndex: number;
	hours: OpeningHours;
};
type SourceTimeOff = TimeOff & { staffId: string };

export type CalendarInput = {
	zone: string;
	locale: string;
	locationHours: OpeningHours;
	appointments: SourceAppointment[];
	assigned: SourceStaff[];
	timeOff: SourceTimeOff[];
};

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/**
 * A stylist's time off on one day: whether it covers the whole day, and any part-day time off as
 * local minutes with a label such as "2:00 – 5:00 PM".
 */
function timeOffOn(staffId: string, date: string, input: CalendarInput) {
	const entries = input.timeOff.filter(
		(entry) => entry.staffId === staffId && offMinutesOn(entry, date) !== null
	);
	return {
		isOff: entries.some((entry) => !isPartDay(entry)),
		partDayOff: entries.filter(isPartDay).map((entry) => {
			const { start, end } = offMinutesOn(entry, date)!;
			return {
				startMinute: start,
				endMinute: end,
				label: formatMinutesRange(start, end, input.locale)
			};
		})
	};
}

function card(appointment: SourceAppointment, input: CalendarInput) {
	return {
		id: appointment.id,
		status: appointment.status,
		online: appointment.source === 'online',
		colorIndex: appointment.staffColor,
		timeLabel: formatTime(appointment.startsAt, input.locale, input.zone),
		clientName: `${appointment.clientFirstName} ${appointment.clientLastName}`.trim(),
		hasAllergies: appointment.clientHasAllergies ?? false,
		serviceNames: appointment.services.map((service) => service.name).join(', ')
	};
}

const isOnGrid = (appointment: SourceAppointment) =>
	appointment.status === 'booked' || appointment.status === 'completed';

/**
 * Cancelled appointments and no-shows don't occupy the stylist's time, so a new booking can
 * overlap them. They're listed separately, which means grid cards in a column never overlap.
 */
export function buildDayView(date: string, input: CalendarInput) {
	const day = dayOfWeek(date);
	const onGrid = input.appointments.filter(isOnGrid);

	const positioned = onGrid.map((appointment) => {
		const start = toLocal(appointment.startsAt, input.zone);
		const end = toLocal(appointment.endsAt, input.zone);
		const blocked = toLocal(appointment.blockedUntil ?? appointment.endsAt, input.zone);
		return {
			appointment,
			// Clipped to this day, for appointments crossing midnight.
			startMinute: start.date < date ? 0 : start.minutes,
			endMinute: end.date > date ? MINUTES_PER_DAY : end.minutes,
			blockedEndMinute: blocked.date > date ? MINUTES_PER_DAY : blocked.minutes
		};
	});

	const dayHours = [input.locationHours[day], ...input.assigned.map((person) => person.hours[day])]
		.filter((hours) => hours !== null)
		.map((hours) => ({ start: toMinutes(hours.open), end: toMinutes(hours.close) }));

	const starts = [...dayHours.map((h) => h.start), ...positioned.map((p) => p.startMinute)];
	const ends = [...dayHours.map((h) => h.end), ...positioned.map((p) => p.blockedEndMinute)];

	const startMinute = starts.length ? Math.floor(Math.min(...starts) / 60) * 60 : DEFAULT_START;
	const endMinute = ends.length ? Math.ceil(Math.max(...ends) / 60) * 60 : DEFAULT_END;

	// Everyone assigned here who's still active, plus anyone with an appointment on this day.
	const people = input.assigned
		.filter((person) => person.isActive)
		.map(({ id, name, colorIndex, hours }) => ({
			id,
			name,
			colorIndex,
			hours: hours as OpeningHours | null
		}));
	for (const { appointment } of positioned) {
		if (!people.some((person) => person.id === appointment.staffId)) {
			const assignment = input.assigned.find((person) => person.id === appointment.staffId);
			people.push({
				id: appointment.staffId,
				name: appointment.staffName,
				colorIndex: appointment.staffColor,
				hours: assignment?.hours ?? null
			});
		}
	}

	const columns = people.map((person) => {
		const hours = person.hours?.[day] ?? null;
		return {
			id: person.id,
			name: person.name,
			colorIndex: person.colorIndex,
			...timeOffOn(person.id, date, input),
			working: hours ? { start: toMinutes(hours.open), end: toMinutes(hours.close) } : null,
			appointments: positioned
				.filter(({ appointment }) => appointment.staffId === person.id)
				.map(({ appointment, startMinute: start, endMinute: end, blockedEndMinute }) => ({
					...card(appointment, input),
					startMinute: start,
					endMinute: end,
					blockedEndMinute
				}))
		};
	});

	const slots: number[] = [];
	for (let minute = startMinute; minute < endMinute; minute += SLOT_MINUTES) slots.push(minute);

	return {
		startMinute,
		endMinute,
		slots,
		slotMinutes: SLOT_MINUTES,
		columns,
		offGrid: input.appointments
			.filter((appointment) => !isOnGrid(appointment))
			.map((appointment) => ({ ...card(appointment, input), staffName: appointment.staffName }))
	};
}

/** One row per stylist and one column per day. */
export function buildWeekView(dates: string[], input: CalendarInput) {
	const people = input.assigned
		.filter((person) => person.isActive)
		.map(({ id, name, colorIndex }) => ({ id, name, colorIndex }));
	for (const appointment of input.appointments.filter(isOnGrid)) {
		if (!people.some((person) => person.id === appointment.staffId)) {
			people.push({
				id: appointment.staffId,
				name: appointment.staffName,
				colorIndex: appointment.staffColor
			});
		}
	}

	return {
		rows: people.map((person) => ({
			...person,
			days: dates.map((date) => ({
				date,
				...timeOffOn(person.id, date, input),
				appointments: input.appointments
					.filter(
						(appointment) =>
							isOnGrid(appointment) &&
							appointment.staffId === person.id &&
							toLocal(appointment.startsAt, input.zone).date === date
					)
					.map((appointment) => ({
						...card(appointment, input),
						// Local minutes since midnight, so today's column can show what's past.
						startMinute: toLocal(appointment.startsAt, input.zone).minutes,
						endMinute: toLocal(appointment.endsAt, input.zone).minutes
					}))
			}))
		}))
	};
}
