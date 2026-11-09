import { describe, expect, it } from 'vitest';
import { internationalDigits, textMessageLink, whatsAppLink } from './reminder-links';

describe('internationalDigits', () => {
	it.each([
		['+1 (555) 010-0100', '15550100100'],
		['+251 91 123 4567', '251911234567'],
		['0044 20 7946 0958', '442079460958']
	])('reads %s', (phone, expected) => {
		expect(internationalDigits(phone)).toBe(expected);
	});

	it.each(['555 0100', '(555) 010-0100', '', '+12'])(
		'refuses %j, whose country can’t be known',
		(phone) => {
			expect(internationalDigits(phone)).toBeNull();
		}
	);
});

describe('reminder links', () => {
	const message = 'Hi Jane, see you at 9:30 & bring 2 photos?';

	it('builds a WhatsApp link with the message encoded', () => {
		const link = whatsAppLink('+1 555 010 0100', message);

		expect(link).toBe(`https://wa.me/15550100100?text=${encodeURIComponent(message)}`);
		expect(decodeURIComponent(new URL(link as string).searchParams.get('text') ?? '')).toBe(
			message
		);
	});

	it('offers no WhatsApp link for a local number', () => {
		expect(whatsAppLink('555 0100', message)).toBeNull();
	});

	it('builds a text message link for local and international numbers', () => {
		expect(textMessageLink('555 0100', message)).toBe(
			`sms:5550100?&body=${encodeURIComponent(message)}`
		);
		expect(textMessageLink('+1 (555) 010-0100', message)).toMatch(/^sms:\+15550100100\?&body=/);
		expect(textMessageLink('', message)).toBeNull();
	});
});
