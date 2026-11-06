/** The largest price accepted, in minor units. Well within Postgres integer range. */
const MAX_MINOR = 1_000_000_000;

/** Decimal places for a currency, e.g. 2 for USD, 0 for JPY, 3 for KWD. */
export function currencyDigits(currency: string): number {
	return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
		.maximumFractionDigits as number;
}

/**
 * Parses typed input into minor units, using string operations so floats never touch money.
 * Accepts `.` or `,` as the decimal mark. Returns null for anything ambiguous: `1,000` in a
 * 2-decimal currency is rejected rather than guessed.
 */
export function parseMoney(input: string, currency: string): number | null {
	const match = /^(\d+)(?:[.,](\d+))?$/.exec(input.trim());
	if (!match) return null;

	const whole = match[1] as string;
	const fraction = match[2] ?? '';
	const digits = currencyDigits(currency);
	if (fraction.length > digits) return null;

	const minor = Number(whole + fraction.padEnd(digits, '0'));
	return Number.isSafeInteger(minor) && minor <= MAX_MINOR ? minor : null;
}

/** Minor units as editable text, e.g. 4550 USD becomes `45.50`. */
export function minorToInput(minor: number, currency: string): string {
	const digits = currencyDigits(currency);
	if (digits === 0) return String(minor);

	const text = String(minor).padStart(digits + 1, '0');
	return `${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

/** Display only. Division is safe here because the result is never stored or calculated on. */
export function formatMoney(minor: number, currency: string, locale: string): string {
	return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(
		minor / 10 ** currencyDigits(currency)
	);
}
