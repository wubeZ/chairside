import { DEMO_MODE } from '$app/env/private';
import { canSendEmail } from '#lib/server/email.ts';
import { describeError } from '#lib/server/errors.ts';
import { sendCalendarUpdates } from '#lib/server/calendar-entries.ts';
import { sendDueReminders } from '#lib/server/reminder-emails.ts';

const EVERY_MS = 5 * 60 * 1000;
const FIRST_RUN_MS = 30 * 1000;

/**
 * Sends due reminder emails and calendar updates every 5 minutes, inside the app, so a host
 * needs no separate scheduler. Without an email provider there's nothing to send, and the demo's
 * clients aren't real. Running on several servers at once is safe, because each email is
 * claimed first.
 */
export function startEmailJobs() {
	if (DEMO_MODE || !canSendEmail()) return;

	let running = false;
	async function run() {
		if (running) return;
		running = true;
		try {
			await sendDueReminders();
		} catch (error) {
			console.error(`Reminder job failed: ${describeError(error)}`);
		}
		try {
			await sendCalendarUpdates();
		} catch (error) {
			console.error(`Calendar update job failed: ${describeError(error)}`);
		}
		running = false;
	}

	// Timers that don't hold the process open, so the server can still stop cleanly.
	const first = setTimeout(run, FIRST_RUN_MS);
	const every = setInterval(run, EVERY_MS);
	first.unref();
	every.unref();
	process.on('sveltekit:shutdown', () => {
		clearTimeout(first);
		clearInterval(every);
	});
}
