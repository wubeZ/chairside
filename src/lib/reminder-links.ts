/**
 * WhatsApp needs the full international number. A number saved with a leading + or 00 has one;
 * any other number is local, and its country can't be known, so WhatsApp isn't offered.
 */
export function internationalDigits(phone: string): string | null {
	const trimmed = phone.trim();
	const digits = trimmed.replace(/\D/g, '');
	if (trimmed.startsWith('+')) return digits.length >= 8 ? digits : null;
	if (trimmed.startsWith('00')) return digits.length >= 10 ? digits.slice(2) : null;
	return null;
}

export function whatsAppLink(phone: string, message: string): string | null {
	const digits = internationalDigits(phone);
	return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null;
}

/** Opens the device's messaging app. The `?&body=` form works on both iOS and Android. */
export function textMessageLink(phone: string, message: string): string | null {
	const number = phone.replace(/[^\d+]/g, '');
	return number ? `sms:${number}?&body=${encodeURIComponent(message)}` : null;
}
