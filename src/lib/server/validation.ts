import { z } from 'zod';
import { isValidDate } from '#lib/dates.ts';
import { parseMoney } from '#lib/money.ts';
import { isCurrency, isLocale, isTimeZone } from '#lib/settings-options.ts';
import { m } from '#lib/paraglide/messages.js';
import {
	BOOKING_CUTOFF_HOURS,
	BOOKING_NOTICE_MINUTES,
	BOOKING_WINDOW_DAYS
} from '#lib/booking-options.ts';
import { BOOKING_SLUG } from '#lib/booking-slug.ts';
import { isReminderHours } from '#lib/reminder-hours.ts';
import { isWeekStart } from '#lib/week-start.ts';
import type { PaymentMethod, PaymentPart } from '#lib/server/payments.ts';

const text = (max: number) =>
	z
		.string({ error: () => m.error_required() })
		.trim()
		.max(max, { error: () => m.error_too_long() })
		// Postgres can't store NUL characters, so they would otherwise cause a server error.
		.refine((value) => !value.includes('\0'), { error: () => m.error_invalid_text() });

const required = (max = 200) => text(max).min(1, { error: () => m.error_required() });

const currency = z
	.string({ error: () => m.error_currency() })
	.refine(isCurrency, { error: () => m.error_currency() });
const locale = z
	.string({ error: () => m.error_locale() })
	.refine(isLocale, { error: () => m.error_locale() });
const timeZone = z
	.string({ error: () => m.error_time_zone() })
	.refine(isTimeZone, { error: () => m.error_time_zone() });

export const uuidSchema = z.uuid();

export const profileSchema = z.object({ name: required(100) });

export const companySchema = z.object({
	name: required(),
	currency,
	locale,
	weekStart: z.coerce.number().refine(isWeekStart, { error: () => m.error_week_start() }),
	/** Empty means no reminder emails. */
	reminderEmailHours: z.preprocess(
		(value) => (value === '' || value === undefined ? null : value),
		z.coerce
			.number()
			.refine(isReminderHours, { error: () => m.error_generic() })
			.nullable()
	)
});

export const setupSchema = companySchema
	.omit({ weekStart: true, reminderEmailHours: true })
	.extend({ locationName: required(), timeZone });

/** An empty field means no pin. */
const coordinate = (limit: number) =>
	z.preprocess(
		(value) => (value === '' || value === undefined ? null : value),
		z.coerce
			.number({ error: () => m.error_map_pin() })
			.min(-limit, { error: () => m.error_map_pin() })
			.max(limit, { error: () => m.error_map_pin() })
			.nullable()
	);

export const locationSchema = z
	.object({
		name: required(),
		address: text(500).default(''),
		phone: text(50).default(''),
		timeZone,
		latitude: coordinate(90),
		longitude: coordinate(180)
	})
	.refine((value) => (value.latitude === null) === (value.longitude === null), {
		path: ['latitude'],
		error: () => m.error_map_pin()
	});

/** A manager's locations, from the form's `locationId` checkboxes. */
export const locationIdsSchema = z
	.array(z.uuid({ error: () => m.error_choice() }))
	.min(1, { error: () => m.error_invite_locations() })
	.transform((ids) => [...new Set(ids)]);

/**
 * An admin, a manager of chosen locations, or a stylist linked to their staff record. Pass the
 * form's `locationId` values as `locationIds`.
 */
export const inviteSchema = z
	.object({
		email: z
			.string({ error: () => m.error_required() })
			.trim()
			.toLowerCase()
			.pipe(z.email({ error: () => m.error_email() })),
		role: z
			.enum(['admin', 'manager', 'stylist'], { error: () => m.error_choice() })
			.default('admin'),
		staffId: z.union([z.literal(''), z.uuid({ error: () => m.error_choice() })]).default(''),
		locationIds: z.array(z.string()).default([])
	})
	.transform((value, ctx) => {
		const { email } = value;
		if (value.role === 'stylist') {
			if (!value.staffId) {
				ctx.addIssue({ code: 'custom', path: ['staffId'], message: m.error_invite_staff() });
				return z.NEVER;
			}
			return {
				email,
				role: 'stylist' as const,
				staffId: value.staffId,
				locationIds: [] as string[]
			};
		}
		if (value.role === 'manager') {
			const locations = locationIdsSchema.safeParse(value.locationIds);
			if (!locations.success) {
				ctx.addIssue({
					code: 'custom',
					path: ['locationIds'],
					message: m.error_invite_locations()
				});
				return z.NEVER;
			}
			return { email, role: 'manager' as const, staffId: null, locationIds: locations.data };
		}
		return { email, role: 'admin' as const, staffId: null, locationIds: [] as string[] };
	});

export type InviteInput = z.output<typeof inviteSchema>;

export const MAX_SERVICE_MINUTES = 12 * 60;

export function serviceSchema(currencyCode: string) {
	return z.object({
		name: required(),
		category: required(100),
		price: z.string({ error: () => m.error_price() }).transform((value, ctx) => {
			const minor = parseMoney(value, currencyCode);
			if (minor === null) {
				ctx.addIssue({ code: 'custom', message: m.error_price() });
				return z.NEVER;
			}
			return minor;
		}),
		durationMinutes: z.coerce
			.number({ error: () => m.error_duration() })
			.int({ error: () => m.error_duration() })
			.min(5, { error: () => m.error_duration() })
			.max(MAX_SERVICE_MINUTES, { error: () => m.error_duration() })
			.multipleOf(5, { error: () => m.error_duration() }),
		bufferMinutes: z.coerce
			.number({ error: () => m.error_buffer() })
			.int({ error: () => m.error_buffer() })
			.min(0, { error: () => m.error_buffer() })
			.max(120, { error: () => m.error_buffer() })
			.multipleOf(5, { error: () => m.error_buffer() })
			.default(0)
	});
}

export const staffSchema = z.object({
	name: required(),
	title: text(100).default(''),
	email: z
		.string()
		.trim()
		.toLowerCase()
		.pipe(z.union([z.literal(''), z.email({ error: () => m.error_email() })]))
		.default(''),
	phone: text(50).default('')
});

const dateField = z
	.string({ error: () => m.error_date() })
	.refine(isValidDate, { error: () => m.error_date() });

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** An optional `HH:MM` time: empty becomes null. */
const optionalTime = z
	.string()
	.trim()
	.default('')
	.pipe(z.union([z.literal(''), z.string().regex(TIME, { error: () => m.error_time() })]))
	.transform((value) => value || null);

/** Whole days, or part of one day when both times are set. */
export const timeOffSchema = z
	.object({
		startDate: dateField,
		endDate: dateField,
		startTime: optionalTime,
		endTime: optionalTime,
		note: text(200).default('')
	})
	.refine((value) => value.endDate >= value.startDate, {
		path: ['endDate'],
		error: () => m.error_date_order()
	})
	.superRefine((value, context) => {
		if ((value.startTime === null) !== (value.endTime === null)) {
			context.addIssue({
				code: 'custom',
				path: [value.startTime === null ? 'startTime' : 'endTime'],
				message: m.error_time_off_times()
			});
		} else if (value.startTime !== null && value.endTime !== null) {
			if (value.endDate !== value.startDate) {
				context.addIssue({
					code: 'custom',
					path: ['endDate'],
					message: m.error_time_off_one_day()
				});
			} else if (value.endTime <= value.startTime) {
				context.addIssue({ code: 'custom', path: ['endTime'], message: m.error_time_order() });
			}
		}
	});

export const clientSchema = z.object({
	firstName: required(100),
	lastName: text(100).default(''),
	email: z
		.string()
		.trim()
		.toLowerCase()
		.pipe(z.union([z.literal(''), z.email({ error: () => m.error_email() })]))
		.default(''),
	phone: text(50).default(''),
	preferences: text(5000).default(''),
	allergies: text(2000).default(''),
	/** The form always sends "true" or "false". Imports leave it out, which means yes. */
	emailReminders: z
		.enum(['true', 'false'])
		.default('true')
		.transform((value) => value === 'true')
});

export const formulaNoteSchema = z
	.object({
		visitDate: dateField,
		staffId: z.union([z.literal(''), z.uuid()]).default(''),
		formula: text(5000).default(''),
		notes: text(5000).default('')
	})
	.refine((value) => value.formula !== '' || value.notes !== '', {
		path: ['formula'],
		error: () => m.error_note_empty()
	});

/** A formula note added from an appointment, which supplies the date and stylist. */
export const appointmentNoteSchema = z
	.object({ formula: text(5000).default(''), notes: text(5000).default('') })
	.refine((value) => value.formula !== '' || value.notes !== '', {
		path: ['formula'],
		error: () => m.error_note_empty()
	});

const oneOf = (allowed: readonly number[]) =>
	z.coerce
		.number({ error: () => m.error_choice() })
		.refine((value) => allowed.includes(value), { error: () => m.error_choice() });

/** The online booking settings form. Services and stylists come from repeated checkboxes. */
export const bookingSettingsSchema = z
	.object({
		enabled: z
			.string()
			.optional()
			.transform((value) => value === 'on'),
		slug: z
			.string()
			.trim()
			.toLowerCase()
			.refine((value) => value === '' || BOOKING_SLUG.test(value), {
				error: () => m.error_booking_slug()
			}),
		minNoticeMinutes: oneOf(BOOKING_NOTICE_MINUTES),
		maxDaysAhead: oneOf(BOOKING_WINDOW_DAYS),
		cancelCutoffHours: oneOf(BOOKING_CUTOFF_HOURS),
		serviceIds: z.array(z.uuid()).default([]),
		staffIds: z.array(z.uuid()).default([])
	})
	.refine((value) => !value.enabled || value.slug !== '', {
		path: ['slug'],
		error: () => m.error_booking_slug_needed()
	});

/** A client's details on the public booking page. */
export const publicBookingSchema = z.object({
	firstName: required(100),
	lastName: text(100).default(''),
	email: z
		.string()
		.trim()
		.toLowerCase()
		.pipe(z.email({ error: () => m.error_email() })),
	phone: required(50)
});

/** A drag on the calendar: which appointment, and the stylist, day and time it was dropped on. */
/** A query for a stylist's free times, from the booking form. Services are capped at 20. */
export const freeTimeQuerySchema = z.object({
	locationId: z.uuid(),
	staffId: z.uuid(),
	date: dateField,
	serviceIds: z.array(z.uuid()).min(1).max(20),
	excludeId: z.uuid().optional()
});

export const moveSchema = z.object({
	id: z.uuid(),
	staffId: z.uuid(),
	date: dateField,
	time: z.string().regex(TIME),
	confirmed: z
		.string()
		.optional()
		.transform((value) => value === '1')
});

/** The whole booking form. New clients are only checked when that option was chosen. */
export const bookingSchema = z
	.object({
		clientMode: z.enum(['existing', 'new']).default('existing'),
		clientId: z.string().default(''),
		newFirstName: text(100).default(''),
		newLastName: text(100).default(''),
		newPhone: text(50).default(''),
		serviceIds: z
			.array(z.uuid({ error: () => m.error_services() }))
			.min(1, { error: () => m.error_services() }),
		staffId: z.uuid({ error: () => m.error_stylist() }),
		date: dateField,
		time: z.string({ error: () => m.error_time() }).regex(TIME, { error: () => m.error_time() }),
		notes: text(2000).default(''),
		confirmed: z.string().default('')
	})
	.superRefine((value, ctx) => {
		if (value.clientMode === 'new') {
			if (!value.newFirstName) {
				ctx.addIssue({ code: 'custom', path: ['newFirstName'], message: m.error_required() });
			}
		} else if (!uuidSchema.safeParse(value.clientId).success) {
			ctx.addIssue({ code: 'custom', path: ['clientId'], message: m.error_client() });
		}
	});

/** The booking form as plain values, since services arrive as repeated fields. */
export function bookingFields(data: FormData) {
	return { ...Object.fromEntries(data), serviceIds: data.getAll('serviceId') };
}

/** The payment form's methods, in the order it shows them. */
export const PAYMENT_METHODS = ['card', 'cash', 'other'] as const satisfies PaymentMethod[];

/**
 * The payment form: an amount for each method used, left empty for the others, and an optional
 * tip with the method it was paid by. Returns one part per method. A method with nothing paid is
 * dropped, unless every amount is zero, as for a free visit.
 */
export function paymentSchema(currencyCode: string) {
	const amount = z
		.string()
		.optional()
		.transform((value, ctx) => {
			if (!value?.trim()) return null;
			const minor = parseMoney(value, currencyCode);
			if (minor === null) {
				ctx.addIssue({ code: 'custom', message: m.error_price() });
				return z.NEVER;
			}
			return minor;
		});

	return z
		.object({
			card: amount,
			cash: amount,
			other: amount,
			tip: amount,
			tipMethod: z.enum(PAYMENT_METHODS, { error: () => m.error_payment_method() })
		})
		.transform((form, ctx) => {
			const entered: PaymentPart[] = PAYMENT_METHODS.flatMap((method) => {
				const amountMinor = form[method];
				return amountMinor === null ? [] : [{ method, amountMinor, tipMinor: 0 }];
			});
			if (form.tip) {
				const paidBy = entered.find((part) => part.method === form.tipMethod);
				if (paidBy) paidBy.tipMinor = form.tip;
				else entered.push({ method: form.tipMethod, amountMinor: 0, tipMinor: form.tip });
			}

			const used = entered.filter((part) => part.amountMinor > 0 || part.tipMinor);
			const [first, ...rest] = used.length > 0 ? used : entered.slice(0, 1);
			if (!first) {
				ctx.addIssue({ code: 'custom', path: ['card'], message: m.error_payment_none() });
				return z.NEVER;
			}
			return [first, ...rest] as [PaymentPart, ...PaymentPart[]];
		});
}

export type FieldErrors = Record<string, string>;

/** Flattens a Zod error to the first message for each field. */
export function fieldErrors(error: z.ZodError): FieldErrors {
	const errors: FieldErrors = {};
	for (const issue of error.issues) {
		const field = String(issue.path[0] ?? 'form');
		errors[field] ??= issue.message;
	}
	return errors;
}

/** Text values from a submitted form, returned to the page so input isn't lost on error. */
export function formValues(data: FormData): Record<string, string> {
	const values: Record<string, string> = {};
	for (const [key, value] of data) {
		if (typeof value === 'string') values[key] = value;
	}
	return values;
}
