import { and, eq, isNull } from 'drizzle-orm';
import { appointment, client, location, staff } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { onLocalDates } from '#lib/server/local-dates.ts';

/** Booked appointments on a date, local to each location, for sending reminders. */
export async function listReminders(companyId: string, date: string, locationId: string | null) {
	return withTenant(companyId, (tx) =>
		tx
			.select({
				id: appointment.id,
				startsAt: appointment.startsAt,
				reminderSentAt: appointment.reminderSentAt,
				reminderEmailedAt: appointment.reminderEmailedAt,
				timeZone: location.timeZone,
				locationName: location.name,
				staffName: staff.name,
				clientId: client.id,
				clientFirstName: client.firstName,
				clientLastName: client.lastName,
				clientPhone: client.phone
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.innerJoin(client, eq(client.id, appointment.clientId))
			.where(
				and(
					eq(appointment.status, 'booked'),
					onLocalDates(date, date),
					isNull(client.deletedAt),
					locationId ? eq(appointment.locationId, locationId) : undefined
				)
			)
			.orderBy(appointment.startsAt)
	);
}

/** Returns false if the appointment isn't this company's. */
export async function setReminderSent(
	companyId: string,
	appointmentId: string,
	sent: boolean,
	now: Date = new Date()
): Promise<boolean> {
	const rows = await withTenant(companyId, (tx) =>
		tx
			.update(appointment)
			.set({ reminderSentAt: sent ? now : null })
			.where(eq(appointment.id, appointmentId))
			.returning({ id: appointment.id })
	);
	return rows.length > 0;
}
