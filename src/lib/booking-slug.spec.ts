import { describe, expect, it } from 'vitest';
import { BOOKING_SLUG, suggestSlug } from './booking-slug';

describe('suggestSlug', () => {
	it.each([
		['Glow Studio', 'glow-studio'],
		['Café Élan & Co.', 'cafe-elan-co'],
		['  The   Cut  ', 'the-cut'],
		['A', ''],
		['!!!', '']
	])('%j suggests %j', (name, slug) => {
		expect(suggestSlug(name)).toBe(slug);
	});

	it('keeps suggestions to 40 characters, never ending in a hyphen', () => {
		const slug = suggestSlug('The Very Long Name Of A Salon That Keeps Going On');
		expect(slug.length).toBeLessThanOrEqual(40);
		expect(BOOKING_SLUG.test(slug)).toBe(true);
	});
});

describe('BOOKING_SLUG', () => {
	it.each(['glow', 'glow-studio-2'])('accepts %j', (slug) =>
		expect(BOOKING_SLUG.test(slug)).toBe(true)
	);
	it.each(['gl', '-glow', 'glow-', 'Glow', 'glow studio', 'glöw'])('rejects %j', (slug) =>
		expect(BOOKING_SLUG.test(slug)).toBe(false)
	);
});

describe('booking options', () => {
	it('include the database defaults, so the settings page can show them', async () => {
		const options = await import('./booking-options');
		expect(options.BOOKING_NOTICE_MINUTES).toContain(120);
		expect(options.BOOKING_WINDOW_DAYS).toContain(60);
		expect(options.BOOKING_CUTOFF_HOURS).toContain(24);
	});
});
