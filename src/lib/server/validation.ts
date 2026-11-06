import { z } from 'zod';
import { isValidDate } from '#lib/dates.ts';
import { parseMoney } from '#lib/money.ts';
import { isCurrency, isLocale, isTimeZone } from '#lib/settings-options.ts';
import { m } from '#lib/paraglide/messages.js';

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

export const companySchema = z.object({ name: required(), currency, locale });

export const setupSchema = companySchema.extend({ locationName: required(), timeZone });

export const locationSchema = z.object({
	name: required(),
	address: text(500).default(''),
	phone: text(50).default(''),
	timeZone
});

export const inviteSchema = z.object({
	email: z
		.string({ error: () => m.error_required() })
		.trim()
		.toLowerCase()
		.pipe(z.email({ error: () => m.error_email() }))
});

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
			.multipleOf(5, { error: () => m.error_duration() })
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

export const timeOffSchema = z
	.object({ startDate: dateField, endDate: dateField, note: text(200).default('') })
	.refine((value) => value.endDate >= value.startDate, {
		path: ['endDate'],
		error: () => m.error_date_order()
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
	allergies: text(2000).default('')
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
