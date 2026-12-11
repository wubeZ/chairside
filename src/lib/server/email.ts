import { appendFile } from 'node:fs/promises';
import { createTransport } from 'nodemailer';
import { dev } from '$app/env';
import { EMAIL_DEV_OUTBOX, EMAIL_FROM, SMTP_URL } from '$app/env/private';
import { describeSmtpError, smtpOptions } from '#lib/server/smtp.ts';

export type Email = {
	to: string;
	subject: string;
	text: string;
	/** A calendar invitation, which mail apps show with a button to add it to the calendar. */
	calendar?: { method: 'REQUEST' | 'CANCEL'; content: string };
};

/**
 * Sends through any email provider's SMTP server. Created on first use, so the app starts, and
 * the tests run, without one.
 */
let smtp: ReturnType<typeof createTransport> | undefined;

function smtpTransport() {
	if (!SMTP_URL) return undefined;
	if (!EMAIL_FROM) throw new Error('EMAIL_FROM must be set when SMTP_URL is');
	smtp ??= createTransport(smtpOptions(SMTP_URL));
	return smtp;
}

/**
 * Whether emails actually reach anyone. False in production until an email provider is set up,
 * so callers can offer another way, such as a link to copy.
 */
export function canSendEmail(): boolean {
	return Boolean(SMTP_URL || EMAIL_DEV_OUTBOX) || dev;
}

/**
 * Sends an email through the provider in SMTP_URL. Tests append to the outbox file and
 * development prints to the console. Anywhere else this throws rather than logging, because
 * emails contain sign-in tokens.
 */
/** The bare address in EMAIL_FROM, which calendar invitations name as the organizer. */
export function senderAddress(): string | null {
	if (!EMAIL_FROM) return null;
	return EMAIL_FROM.match(/<([^>]+)>/)?.[1] ?? EMAIL_FROM.trim();
}

export async function sendEmail(email: Email): Promise<void> {
	if (EMAIL_DEV_OUTBOX) {
		await appendFile(EMAIL_DEV_OUTBOX, JSON.stringify(email) + '\n');
		return;
	}

	const transport = smtpTransport();
	if (transport) {
		try {
			const { calendar, ...message } = email;
			await transport.sendMail({
				from: EMAIL_FROM,
				...message,
				...(calendar && {
					icalEvent: { method: calendar.method, content: calendar.content, filename: 'invite.ics' }
				})
			});
		} catch (error) {
			console.error(`Email provider error: ${describeSmtpError(error)}`);
			throw error;
		}
		return;
	}

	if (dev) {
		const invite = email.calendar ? `\n\n[calendar ${email.calendar.method} attached]` : '';
		console.info(`[email] To: ${email.to}\nSubject: ${email.subject}\n\n${email.text}${invite}`);
		return;
	}

	throw new Error('No email provider is configured');
}
