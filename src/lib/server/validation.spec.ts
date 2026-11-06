import { describe, expect, it } from 'vitest';
import { companySchema, fieldErrors, inviteSchema, locationSchema } from './validation';

const validCompany = { name: 'Salon', currency: 'EUR', locale: 'de-DE' };

describe('companySchema', () => {
	it('accepts valid settings and trims the name', () => {
		const result = companySchema.parse({ ...validCompany, name: '  Salon  ' });

		expect(result.name).toBe('Salon');
	});

	it.each([
		['a blank name', { name: '   ' }, 'name'],
		['an unknown currency', { currency: 'ZZZ' }, 'currency'],
		['a lowercase currency', { currency: 'eur' }, 'currency'],
		['an unknown locale', { locale: 'xx-XX' }, 'locale']
	])('rejects %s', (_name, change, field) => {
		const result = companySchema.safeParse({ ...validCompany, ...change });

		expect(result.success).toBe(false);
		expect(fieldErrors(result.error!)).toHaveProperty(field);
	});
});

describe('locationSchema', () => {
	it('accepts UTC and real IANA zones', () => {
		for (const timeZone of ['UTC', 'Africa/Addis_Ababa', 'America/New_York']) {
			expect(locationSchema.safeParse({ name: 'Main', timeZone }).success).toBe(true);
		}
	});

	it('rejects unknown time zones', () => {
		expect(locationSchema.safeParse({ name: 'Main', timeZone: 'Mars/Olympus' }).success).toBe(
			false
		);
	});
});

describe('text fields', () => {
	it('rejects NUL characters, which Postgres cannot store', () => {
		const result = companySchema.safeParse({ ...validCompany, name: 'Sal\0on' });

		expect(result.success).toBe(false);
	});
});

describe('inviteSchema', () => {
	it('normalizes email addresses', () => {
		expect(inviteSchema.parse({ email: '  Person@Example.COM ' }).email).toBe('person@example.com');
	});

	it('rejects invalid addresses', () => {
		expect(inviteSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
	});
});
