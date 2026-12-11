import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { recordEvent, type Actor } from '#lib/server/audit.ts';
import {
	appointment,
	appointmentService,
	client,
	formulaNote,
	location,
	service,
	staff
} from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { paid } from '#lib/server/payments.ts';
import { m } from '#lib/paraglide/messages.js';

/** Everything held about a client, for answering a data request. Null if not found. */
export async function buildClientExport(companyId: string, clientId: string, actor: Actor) {
	return withTenant(companyId, async (tx) => {
		const [person] = await tx
			.select()
			.from(client)
			.where(and(eq(client.id, clientId), isNull(client.deletedAt)));
		if (!person) return null;

		const visits = await tx
			.select({
				id: appointment.id,
				startsAt: appointment.startsAt,
				endsAt: appointment.endsAt,
				timeZone: location.timeZone,
				location: location.name,
				stylist: staff.name,
				status: appointment.status,
				notes: appointment.notes,
				amountPaidMinor: paid.amountMinor,
				tipMinor: paid.tipMinor,
				currency: paid.currency,
				paymentMethods: paid.methods
			})
			.from(appointment)
			.innerJoin(location, eq(location.id, appointment.locationId))
			.innerJoin(staff, eq(staff.id, appointment.staffId))
			.leftJoin(paid, eq(paid.appointmentId, appointment.id))
			.where(eq(appointment.clientId, clientId))
			.orderBy(desc(appointment.startsAt));

		const lines = await tx
			.select({ appointmentId: appointmentService.appointmentId, name: service.name })
			.from(appointmentService)
			.innerJoin(service, eq(service.id, appointmentService.serviceId))
			.innerJoin(appointment, eq(appointment.id, appointmentService.appointmentId))
			.where(eq(appointment.clientId, clientId));

		const notes = await tx
			.select({
				visitDate: formulaNote.visitDate,
				stylist: staff.name,
				formula: formulaNote.formula,
				notes: formulaNote.notes
			})
			.from(formulaNote)
			.leftJoin(staff, eq(staff.id, formulaNote.staffId))
			.where(eq(formulaNote.clientId, clientId))
			.orderBy(desc(formulaNote.visitDate));

		await recordEvent(tx, companyId, actor, 'client_exported', clientId);

		return {
			exportedAt: new Date().toISOString(),
			client: {
				id: person.id,
				firstName: person.firstName,
				lastName: person.lastName,
				email: person.email,
				phone: person.phone,
				preferences: person.preferences,
				allergies: person.allergies,
				emailReminders: person.emailReminders,
				archivedAt: person.archivedAt,
				createdAt: person.createdAt
			},
			appointments: visits.map((visit) => ({
				...visit,
				services: lines.filter((line) => line.appointmentId === visit.id).map((line) => line.name)
			})),
			formulaNotes: notes
		};
	});
}

/**
 * Irreversibly erases a client's personal data. Their appointments and payments stay, with no
 * personal details, because deleting them would silently change past revenue, and businesses
 * often have to keep financial records. Refuses while the client has upcoming appointments.
 */
export async function deleteClientData(
	companyId: string,
	clientId: string,
	actor: Actor,
	now: Date = new Date()
): Promise<'ok' | 'not_found' | 'has_bookings'> {
	return withTenant(companyId, async (tx) => {
		const [person] = await tx
			.select({ id: client.id })
			.from(client)
			.where(and(eq(client.id, clientId), isNull(client.deletedAt)))
			.for('update');
		if (!person) return 'not_found';

		const upcoming = await tx
			.select({ id: appointment.id })
			.from(appointment)
			.where(
				and(
					eq(appointment.clientId, clientId),
					eq(appointment.status, 'booked'),
					gt(appointment.startsAt, now)
				)
			)
			.limit(1);
		if (upcoming.length > 0) return 'has_bookings';

		await tx
			.update(client)
			.set({
				firstName: m.client_deleted_name(),
				lastName: '',
				email: '',
				phone: '',
				preferences: '',
				allergies: '',
				archivedAt: now,
				deletedAt: now
			})
			.where(eq(client.id, clientId));
		await tx.delete(formulaNote).where(eq(formulaNote.clientId, clientId));
		await tx.update(appointment).set({ notes: '' }).where(eq(appointment.clientId, clientId));

		await recordEvent(tx, companyId, actor, 'client_deleted', clientId);
		return 'ok';
	});
}
