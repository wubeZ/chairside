import { appendFile } from 'node:fs/promises';
import { dev } from '$app/env';
import { EMAIL_DEV_OUTBOX } from '$app/env/private';

export type Email = { to: string; subject: string; text: string };

/**
 * No email provider is chosen yet. Outside development this throws rather than logging,
 * because emails contain sign-in tokens. Connect a provider here before launch.
 */
export async function sendEmail(email: Email): Promise<void> {
	if (EMAIL_DEV_OUTBOX) {
		await appendFile(EMAIL_DEV_OUTBOX, JSON.stringify(email) + '\n');
		return;
	}

	if (dev) {
		console.info(`[email] To: ${email.to}\nSubject: ${email.subject}\n\n${email.text}`);
		return;
	}

	throw new Error('No email provider is configured');
}
