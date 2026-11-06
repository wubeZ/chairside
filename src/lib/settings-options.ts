export type Option = { value: string; label: string };

/** Offered date and number formats. Each sets date order and 12 or 24-hour time. */
export const LOCALES = [
	'en-US',
	'en-CA',
	'en-GB',
	'en-AU',
	'en-ZA',
	'de-DE',
	'es-ES',
	'es-MX',
	'fr-FR',
	'it-IT',
	'nl-NL',
	'pt-BR',
	'ar-AE',
	'am-ET',
	'hi-IN',
	'ja-JP'
] as const;

export function isLocale(value: string): boolean {
	return (LOCALES as readonly string[]).includes(value);
}

export function isCurrency(value: string): boolean {
	return Intl.supportedValuesOf('currency').includes(value);
}

export function isTimeZone(value: string): boolean {
	return value === 'UTC' || Intl.supportedValuesOf('timeZone').includes(value);
}

export function localeOptions(): Option[] {
	return LOCALES.map((value) => ({ value, label: formatExample(value) }));
}

export function currencyOptions(displayLocale: string): Option[] {
	const names = new Intl.DisplayNames(displayLocale, { type: 'currency' });
	return Intl.supportedValuesOf('currency').map((value) => ({
		value,
		label: `${value} - ${names.of(value)}`
	}));
}

export function timeZoneOptions(): Option[] {
	return ['UTC', ...Intl.supportedValuesOf('timeZone')].map((value) => ({
		value,
		label: value.replaceAll('_', ' ')
	}));
}

/** A fixed sample date, so each format's label is stable between server and browser. */
function formatExample(locale: string): string {
	const sample = new Intl.DateTimeFormat(locale, {
		dateStyle: 'short',
		timeStyle: 'short',
		timeZone: 'UTC'
	}).format(Date.UTC(2026, 11, 31, 14, 30));
	const name = new Intl.DisplayNames('en', { type: 'language' }).of(locale);
	return `${name} (${sample})`;
}
