import { describe, expect, it } from 'vitest';
import {
	companySchema,
	fieldErrors,
	inviteSchema,
	locationSchema,
	serviceSchema,
	timeOffSchema
} from './validation';

const validCompany = { name: 'Salon', currency: 'EUR', locale: 'de-DE', weekStart: '1' };

describe('companySchema', () => {
	it('accepts valid settings and trims the name', () => {
		const result = companySchema.parse({ ...validCompany, name: '  Salon  ' });

		expect(result.name).toBe('Salon');
		expect(result.weekStart).toBe(1);
	});

	it.each([
		['a blank name', { name: '   ' }, 'name'],
		['an unknown currency', { currency: 'ZZZ' }, 'currency'],
		['a lowercase currency', { currency: 'eur' }, 'currency'],
		['an unknown locale', { locale: 'xx-XX' }, 'locale'],
		['a Wednesday week start', { weekStart: '3' }, 'weekStart'],
		['a missing week start', { weekStart: '' }, 'weekStart']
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

describe('location map pin', () => {
	const location = { name: 'Main', timeZone: 'UTC' };

	it('treats empty coordinates as no pin', () => {
		const result = locationSchema.parse({ ...location, latitude: '', longitude: '' });

		expect(result).toMatchObject({ latitude: null, longitude: null });
	});

	it('reads coordinates sent as text', () => {
		const result = locationSchema.parse({ ...location, latitude: '40.7128', longitude: '-74.006' });

		expect(result).toMatchObject({ latitude: 40.7128, longitude: -74.006 });
	});

	it.each([
		['a latitude past the pole', { latitude: '91', longitude: '0' }],
		['a longitude past the date line', { latitude: '0', longitude: '-181' }],
		['text', { latitude: 'north', longitude: '0' }],
		['only one of the two', { latitude: '40.7', longitude: '' }]
	])('rejects %s', (_name, pin) => {
		expect(locationSchema.safeParse({ ...location, ...pin }).success).toBe(false);
	});
});

describe('serviceSchema buffer', () => {
	const service = { name: 'Colour', category: 'Colour', price: '90', durationMinutes: '60' };

	it('defaults to no buffer, and accepts 5-minute steps up to two hours', () => {
		expect(serviceSchema('USD').parse(service).bufferMinutes).toBe(0);
		expect(serviceSchema('USD').parse({ ...service, bufferMinutes: '15' }).bufferMinutes).toBe(15);
		expect(serviceSchema('USD').parse({ ...service, bufferMinutes: '120' }).bufferMinutes).toBe(
			120
		);
	});

	it.each(['7', '125', '-5', 'soon'])('rejects %j', (bufferMinutes) => {
		const result = serviceSchema('USD').safeParse({ ...service, bufferMinutes });
		expect(result.success).toBe(false);
		expect(fieldErrors(result.error!)).toHaveProperty('bufferMinutes');
	});
});

describe('timeOffSchema', () => {
	const day = { startDate: '2026-12-24', endDate: '2026-12-24' };
	const errorsFor = (value: Record<string, string>) => {
		const result = timeOffSchema.safeParse(value);
		return result.success ? {} : fieldErrors(result.error);
	};

	it('treats empty times as whole days', () => {
		expect(timeOffSchema.parse({ ...day, startTime: '', endTime: '' })).toMatchObject({
			startTime: null,
			endTime: null
		});
		expect(timeOffSchema.parse(day)).toMatchObject({ startTime: null, endTime: null });
	});

	it('accepts part of one day', () => {
		expect(timeOffSchema.parse({ ...day, startTime: '14:00', endTime: '17:30' })).toMatchObject({
			startTime: '14:00',
			endTime: '17:30'
		});
	});

	it('needs both times, or neither', () => {
		expect(errorsFor({ ...day, startTime: '14:00' })).toHaveProperty('endTime');
		expect(errorsFor({ ...day, endTime: '17:00' })).toHaveProperty('startTime');
	});

	it('keeps part-day time off to one day, ending after it starts', () => {
		const twoDays = { ...day, endDate: '2026-12-25', startTime: '14:00', endTime: '17:00' };
		expect(errorsFor(twoDays)).toHaveProperty('endDate');
		expect(errorsFor({ ...day, startTime: '14:00', endTime: '14:00' })).toHaveProperty('endTime');
		expect(errorsFor({ ...day, startTime: '14:00', endTime: '09:00' })).toHaveProperty('endTime');
	});

	it('rejects a time that isn’t one', () => {
		expect(errorsFor({ ...day, startTime: '25:00', endTime: '26:00' })).toHaveProperty('startTime');
	});
});
