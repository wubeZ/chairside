/**
 * Calendar files (iCalendar, RFC 5545) for a client's appointment. Gmail, Apple Mail and Outlook
 * offer to add one sent with an email, and later files with the same UID and a higher sequence
 * update or remove that entry.
 */

export type CalendarEvent = {
	/** Stays the same for the appointment's whole life, so updates replace the entry. */
	uid: string;
	sequence: number;
	startsAt: Date;
	endsAt: Date;
	summary: string;
	location: string;
	description: string;
	cancelled: boolean;
	/** For invitations sent by email. A downloaded file has neither. */
	organizer?: { name: string; email: string };
	attendee?: { name: string; email: string };
};

/**
 * REQUEST adds or updates an entry from an email, CANCEL removes it, and PUBLISH is a plain file
 * to download and open.
 */
export type CalendarMethod = 'REQUEST' | 'CANCEL' | 'PUBLISH';

/** UTC, in the basic format calendar files use: 20300108T100000Z. */
export function calendarTime(instant: Date): string {
	return instant
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');
}

/** Text values escape backslashes, semicolons, commas and line breaks. */
function escapeText(value: string): string {
	return value
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r?\n/g, '\\n');
}

/** A quoted parameter value can't hold quotes, and line breaks would end the line. */
function quoteParam(value: string): string {
	return `"${value.replace(/["\r\n]/g, ' ')}"`;
}

/** Lines longer than 75 bytes continue on the next line after a space, as the format requires. */
function fold(line: string): string {
	const encoder = new TextEncoder();
	const parts: string[] = [];
	let current = '';
	for (const char of line) {
		const limit = parts.length === 0 ? 75 : 74;
		if (encoder.encode(current + char).length > limit) {
			parts.push(current);
			current = char;
		} else {
			current += char;
		}
	}
	parts.push(current);
	return parts.join('\r\n ');
}

export function calendarFile(
	event: CalendarEvent,
	method: CalendarMethod,
	now: Date = new Date()
): string {
	const invite = method !== 'PUBLISH';
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Chairside//Appointments//EN',
		'CALSCALE:GREGORIAN',
		`METHOD:${method}`,
		'BEGIN:VEVENT',
		`UID:${event.uid}`,
		`SEQUENCE:${event.sequence}`,
		`DTSTAMP:${calendarTime(now)}`,
		`DTSTART:${calendarTime(event.startsAt)}`,
		`DTEND:${calendarTime(event.endsAt)}`,
		`SUMMARY:${escapeText(event.summary)}`,
		`LOCATION:${escapeText(event.location)}`,
		`DESCRIPTION:${escapeText(event.description)}`,
		`STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
		'TRANSP:OPAQUE'
	];
	if (invite && event.organizer) {
		lines.push(`ORGANIZER;CN=${quoteParam(event.organizer.name)}:mailto:${event.organizer.email}`);
	}
	if (invite && event.attendee) {
		// Already accepted, so calendar apps don't ask the client to reply.
		lines.push(
			`ATTENDEE;CN=${quoteParam(event.attendee.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:${event.attendee.email}`
		);
	}
	if (!event.cancelled) {
		lines.push(
			'BEGIN:VALARM',
			'ACTION:DISPLAY',
			`DESCRIPTION:${escapeText(event.summary)}`,
			'TRIGGER:-PT1H',
			'END:VALARM'
		);
	}
	lines.push('END:VEVENT', 'END:VCALENDAR');
	return lines.map(fold).join('\r\n') + '\r\n';
}

/** A Google Calendar link that opens a new event with the details filled in. */
export function googleCalendarLink(event: CalendarEvent): string {
	const params = new URLSearchParams({
		action: 'TEMPLATE',
		text: event.summary,
		dates: `${calendarTime(event.startsAt)}/${calendarTime(event.endsAt)}`,
		details: event.description,
		location: event.location
	});
	return `https://calendar.google.com/calendar/render?${params}`;
}
