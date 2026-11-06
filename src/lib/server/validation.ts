import { z } from 'zod';
import { isCurrency, isLocale, isTimeZone } from '#lib/settings-options.ts';
import { m } from '#lib/paraglide/messages.js';

const text = (max: number) =>
	z
		.string({ error: () => m.error_required() })
		.trim()
		.max(max, { error: () => m.error_too_long() });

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
