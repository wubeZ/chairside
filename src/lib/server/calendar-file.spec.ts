import { describe, expect, it } from 'vitest';
import { calendarFile, googleCalendarLink, type CalendarEvent } from './calendar-file';

const event: CalendarEvent = {
	uid: 'abc@chairside.test',
	sequence: 2,
	startsAt: new Date('2030-01-08T10:00:00Z'),
	endsAt: new Date('2030-01-08T10:45:00Z'),
	summary: 'Cut, colour at Glow; Studio',
	location: 'Downtown, 12 Main Street',
	description: 'With Alex.\nCall 555 0100.',
	cancelled: false,
	organizer: { name: 'Glow "Studio"', email: 'hello@glow.test' },
	attendee: { name: 'Jane', email: 'jane@example.test' }
};

const NOW = new Date('2029-12-01T08:30:00Z');

describe('calendarFile', () => {
	it('writes an invitation with the details, escaped, and an alert an hour before', () => {
		const file = calendarFile(event, 'REQUEST', NOW);
		const lines = file.split('\r\n');

		expect(file.endsWith('\r\n')).toBe(true);
		expect(lines).toContain('METHOD:REQUEST');
		expect(lines).toContain('UID:abc@chairside.test');
		expect(lines).toContain('SEQUENCE:2');
		expect(lines).toContain('DTSTAMP:20291201T083000Z');
		expect(lines).toContain('DTSTART:20300108T100000Z');
		expect(lines).toContain('DTEND:20300108T104500Z');
		expect(lines).toContain('SUMMARY:Cut\\, colour at Glow\\; Studio');
		expect(lines).toContain('DESCRIPTION:With Alex.\\nCall 555 0100.');
		expect(lines).toContain('STATUS:CONFIRMED');
		expect(lines).toContain('ORGANIZER;CN="Glow  Studio ":mailto:hello@glow.test');
		expect(lines).toContain('TRIGGER:-PT1H');
	});

	it('marks a cancellation, without an alert', () => {
		const file = calendarFile({ ...event, cancelled: true }, 'CANCEL', NOW);
		expect(file).toContain('METHOD:CANCEL');
		expect(file).toContain('STATUS:CANCELLED');
		expect(file).not.toContain('VALARM');
	});

	it('leaves the organizer and client out of a file to download', () => {
		const file = calendarFile(event, 'PUBLISH', NOW);
		expect(file).toContain('METHOD:PUBLISH');
		expect(file).not.toContain('ORGANIZER');
		expect(file).not.toContain('ATTENDEE');
	});

	it('folds long lines at 75 bytes, without splitting a character', () => {
		const long = { ...event, description: 'é'.repeat(100) };
		const lines = calendarFile(long, 'PUBLISH', NOW).split('\r\n');
		const bytes = (text: string) => new TextEncoder().encode(text).length;

		expect(lines.every((line) => bytes(line) <= 75)).toBe(true);
		// Calendar apps join a line that starts with a space onto the one before it.
		const unfolded = lines.join('\r\n').replace(/\r\n /g, '');
		expect(unfolded).toContain(`DESCRIPTION:${'é'.repeat(100)}\r\n`);
	});
});

describe('googleCalendarLink', () => {
	it('fills in the event in UTC', () => {
		const url = new URL(googleCalendarLink(event));
		expect(url.origin).toBe('https://calendar.google.com');
		expect(url.searchParams.get('action')).toBe('TEMPLATE');
		expect(url.searchParams.get('dates')).toBe('20300108T100000Z/20300108T104500Z');
		expect(url.searchParams.get('text')).toBe(event.summary);
		expect(url.searchParams.get('location')).toBe(event.location);
	});
});
