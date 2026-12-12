import { and, asc, eq, gt, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import {
	appointment,
	appointmentService,
	client,
	company,
	location,
	service,
	staff
} from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { logHeldBack, releaseEmail, takeEmail } from '#lib/server/email-limits.ts';
import { sendEmail } from '#lib/server/email.ts';
import { formatLongDate, formatTime, toLocal } from '#lib/server/time.ts';
import { m } from '#lib/paraglide/messages.js';

/** Companies that send reminder emails. Each is then read in its own tenant context. */
async function reminderCompanies(): Promise<string[]> {
	const rows = await db.execute<{ id: string }>(sql`select reminder_email_companies() as id`);
	return rows.map((row) => row.id);
}

/**
 * Emails every reminder that's due, in every company that sends them, and returns how many
 * went out. Safe to run often and from more than one server: each reminder is claimed in the
 * database before it's sent, so it goes out once.
 */
export async function sendDueReminders(now: Date = new Date()): Promise<number> {
	let sent = 0;
	for (const companyId of await reminderCompanies()) {
		sent += await sendCompanyReminders(companyId, now);
	}
	return sent;
}

type Reminder = Awaited<ReturnType<typeof claimDueReminders>>[number];

/**
 * Due means booked, starting within the company's reminder window, and not emailed yet.
 * Appointments booked inside that window are skipped, because the client has only just booked.
 * Clients without an email address, or who asked not to get reminders, are skipped too.
 */
async function claimDueReminders(companyId: string, now: Date) {
	return withTenant(companyId, async (tx) => {
		const [salon] = await tx
			.select({
				name: company.name,
				locale: company.locale,
				hours: company.reminderEmailHours
			})
			.from(company);
		if (!salon?.hours) return [];

		const lead = sql`make_interval(hours => ${salon.hours})`;
		const due = await tx
			.select({ id: appointment.id })
			.from(appointment)
			.innerJoin(client, eq(client.id, appointment.clientId))
			.where(
				and(
					eq(appointment.status, 'booked'),
					isNull(appointment.reminderEmailedAt),
					gt(appointment.startsAt, now),
					lte(appointment.startsAt, sql`${now.toISOString()}::timestamptz + ${lead}`),
					lte(appointment.createdAt, sql`${appointment.startsAt} - ${lead}`),
					isNull(client.deletedAt),
					ne(client.email, ''),
					eq(client.emailReminders, true)
				)
			);
		if (due.length === 0) return [];

		// Another server running the job at the same moment waits here, then finds none left.
		const claimed = await tx
			.update(appointment)
			.set({ reminderEmailedAt: now })
			.where(
				and(
					inArray(
						appointment.id,
						due.map((row) => row.id)
					),
					isNull(appointment.reminderEmailedAt)
				)
			)
			.returning({ id: appointment.id });
		if (claimed.length === 0) return [];
		const ids = claimed.map((row) => row.id);

		const services = await tx
			.select({ appointmentId: appointmentService.appointmentId, name: service.name })
			.from(appointmentService)
			.innerJoin(service, eq(service.id, appointmentService.serviceId))
			.where(inArray(appointmentService.appointmentId, ids))
			.orderBy(asc(service.name));

		const rows = await tx
			.select({
				id: appointment.id,
				startsAt: appointment.startsAt,
				email: client.email,
				firstName: client.firstName,
				staffName: staff.name,
				locationName: location.name,
				address: location.address,
				phone: location.phone,
				timeZone: location.timeZone
			})
			.from(appointment)
			.innerJoin(client, eq(client.id, appointment.clientId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.innerJoin(location, eq(location.id, appointment.locationId))
			.where(inArray(appointment.id, ids));

		return rows.map((row) => ({
			...row,
			salon: { name: salon.name, locale: salon.locale },
			serviceNames: services
				.filter((line) => line.appointmentId === row.id)
				.map((line) => line.name)
		}));
	});
}

/** The reminder email. It never includes notes, allergies or anything else from the client record. */
export function reminderEmail(reminder: Reminder) {
	const { salon } = reminder;
	const date = formatLongDate(toLocal(reminder.startsAt, reminder.timeZone).date, salon.locale);
	const time = formatTime(reminder.startsAt, salon.locale, reminder.timeZone);
	const where = [reminder.locationName, reminder.address].filter(Boolean).join(', ');

	return {
		to: reminder.email,
		subject: m.email_reminder_subject({ salon: salon.name, date }),
		text: m.email_reminder_body({
			name: reminder.firstName,
			salon: salon.name,
			services: reminder.serviceNames.join(', '),
			date,
			time,
			stylist: reminder.staffName,
			where,
			change: reminder.phone
				? m.email_reminder_change_phone({ phone: reminder.phone })
				: m.email_reminder_change({ salon: salon.name })
		})
	};
}

async function sendCompanyReminders(companyId: string, now: Date): Promise<number> {
	let sent = 0;
	let held = 0;
	for (const reminder of await claimDueReminders(companyId, now)) {
		// Released when it isn't sent, so the next run tries again while the appointment is still
		// ahead, and the Reminders page doesn't mark it emailed.
		const release = () =>
			withTenant(companyId, (tx) =>
				tx
					.update(appointment)
					.set({ reminderEmailedAt: null })
					.where(eq(appointment.id, reminder.id))
			);

		const allowance = await takeEmail(companyId, reminder.email, now);
		if (!allowance) {
			held += 1;
			await release();
			continue;
		}
		try {
			await sendEmail(reminderEmail(reminder));
			sent += 1;
		} catch {
			console.error('Failed to send reminder email');
			await releaseEmail(companyId, allowance);
			await release();
		}
	}
	logHeldBack(companyId, held, 'reminder emails');
	return sent;
}
