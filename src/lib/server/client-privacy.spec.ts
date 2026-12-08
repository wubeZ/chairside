import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	completeAppointment,
	createAppointment,
	getAppointment,
	removePayment,
	setAppointmentStatus
} from '#lib/server/appointments.ts';
import { listAuditEvents } from '#lib/server/audit.ts';
import {
	addFormulaNote,
	createClient,
	getClient,
	importClients,
	listClients,
	listFormulaNotes
} from '#lib/server/clients.ts';
import { createCompany, listLocations } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { getReport } from '#lib/server/reports.ts';
import { createService, listServices } from '#lib/server/services.ts';
import { addStaffToLocation, createStaff } from '#lib/server/staff.ts';
import { buildClientExport, deleteClientData } from './client-privacy';

const OWNER = { id: randomUUID(), name: 'Olivia Owner' };
const PAST = '2026-01-12';
const DETAILS = {
	firstName: 'Secret',
	lastName: 'Person',
	email: 'secret@example.test',
	phone: '555 0100',
	preferences: 'SECRET-PREFERENCE',
	allergies: 'SECRET-ALLERGY'
};

let companyId: string;
let locationId: string;
let staffId: string;
let serviceId: string;
const companies: string[] = [];

async function setUpClient() {
	const clientId = await createClient(companyId, DETAILS);
	await addFormulaNote(companyId, clientId, {
		visitDate: PAST,
		staffId,
		formula: 'SECRET-FORMULA',
		notes: 'SECRET-NOTE'
	});
	return clientId;
}

let nextHour = 8;

async function bookAndPay(clientId: string, date = PAST, paid = true) {
	const time = `${String(nextHour++).padStart(2, '0')}:00`;
	const result = await createAppointment(companyId, locationId, {
		client: { id: clientId },
		staffId,
		serviceIds: [serviceId],
		date,
		time,
		notes: 'SECRET-APPOINTMENT-NOTE',
		confirmed: true
	});
	if (result.status !== 'saved') throw new Error(result.status);
	if (paid) {
		await completeAppointment(
			companyId,
			result.id,
			[{ amountMinor: 4000, method: 'card' }],
			new Date(),
			OWNER
		);
	}
	return result.id;
}

beforeAll(async () => {
	await db
		.insert(user)
		.values({ id: OWNER.id, name: OWNER.name, email: `${OWNER.id}@example.test` });
	companyId = await createCompany(OWNER.id, {
		name: 'Salon',
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Main',
		timeZone: 'UTC'
	});
	companies.push(companyId);
	locationId = (await listLocations(companyId))[0]!.id;
	await createService(companyId, {
		name: 'Cut',
		category: 'C',
		priceMinor: 4000,
		durationMinutes: 30
	});
	serviceId = (await listServices(companyId))[0]!.id;
	staffId = await createStaff(companyId, { name: 'Sam', title: '', email: '', phone: '' });
	await addStaffToLocation(companyId, staffId, locationId);
});

afterAll(async () => {
	for (const id of companies) {
		await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
	}
	await db.delete(user).where(inArray(user.id, [OWNER.id]));
});

describe('buildClientExport', () => {
	it('includes the profile, notes, appointments, services and payments', async () => {
		const clientId = await setUpClient();
		await bookAndPay(clientId);

		const data = await buildClientExport(companyId, clientId, OWNER);

		expect(data?.client).toMatchObject(DETAILS);
		expect(data?.formulaNotes[0]).toMatchObject({ formula: 'SECRET-FORMULA', stylist: 'Sam' });
		expect(data?.appointments[0]).toMatchObject({
			location: 'Main',
			stylist: 'Sam',
			status: 'completed',
			amountPaidMinor: 4000,
			currency: 'USD',
			tipMinor: 0,
			paymentMethods: ['card'],
			services: ['Cut'],
			notes: 'SECRET-APPOINTMENT-NOTE'
		});
	});

	it('records who exported it', async () => {
		const clientId = await setUpClient();
		await buildClientExport(companyId, clientId, OWNER);

		const [event] = await listAuditEvents(companyId, { targetId: clientId });

		expect(event).toMatchObject({ action: 'client_exported', actorName: 'Olivia Owner' });
	});
});

describe('deleteClientData', () => {
	it('erases every piece of personal data, anywhere it was stored', async () => {
		const clientId = await setUpClient();
		const appointmentId = await bookAndPay(clientId);

		expect(await deleteClientData(companyId, clientId, OWNER)).toBe('ok');

		// Check the stored rows themselves, not just what the app chooses to show.
		const rows = await withTenant(companyId, (tx) =>
			tx.execute(sql`
				select row_to_json(c)::text as data from client c where c.id = ${clientId}
				union all
				select row_to_json(a)::text from appointment a where a.client_id = ${clientId}
				union all
				select row_to_json(f)::text from formula_note f where f.client_id = ${clientId}
				union all
				select row_to_json(e)::text from audit_event e where e.target_id in (${clientId}, ${appointmentId})
			`)
		);
		const stored = JSON.stringify(rows);

		for (const value of [
			DETAILS.firstName,
			DETAILS.lastName,
			DETAILS.email,
			DETAILS.phone,
			DETAILS.preferences,
			DETAILS.allergies,
			'SECRET-FORMULA',
			'SECRET-NOTE',
			'SECRET-APPOINTMENT-NOTE'
		]) {
			expect(stored).not.toContain(value);
		}
	});

	it('removes the client from the app, but keeps past revenue exactly as it was', async () => {
		const clientId = await setUpClient();
		const appointmentId = await bookAndPay(clientId, '2026-02-02');
		const period = { from: '2026-02-01', to: '2026-02-28', locationId: null };
		const before = await getReport(companyId, period);

		await deleteClientData(companyId, clientId, OWNER);

		expect(await getClient(companyId, clientId)).toBeNull();
		expect(await listFormulaNotes(companyId, clientId)).toEqual([]);
		expect((await listClients(companyId, { query: 'Deleted' })).rows).toEqual([]);
		expect((await listClients(companyId, { query: 'Deleted', archived: true })).rows).toEqual([]);

		const after = await getReport(companyId, period);
		expect(after.totals).toEqual(before.totals);

		const appointment = await getAppointment(companyId, appointmentId);
		expect(appointment?.clientFirstName).toBe('Deleted client');
		expect(appointment?.notes).toBe('');
		expect(appointment?.payment?.amountMinor).toBe(4000);
	});

	it('can’t be repeated, exported afterwards, or used for a new booking', async () => {
		const clientId = await setUpClient();
		await deleteClientData(companyId, clientId, OWNER);

		expect(await deleteClientData(companyId, clientId, OWNER)).toBe('not_found');
		expect(await buildClientExport(companyId, clientId, OWNER)).toBeNull();

		const result = await createAppointment(companyId, locationId, {
			client: { id: clientId },
			staffId,
			serviceIds: [serviceId],
			date: '2031-01-01',
			time: '10:00',
			notes: '',
			confirmed: true
		});
		expect(result.status).toBe('invalid');
	});

	it('waits until upcoming appointments are cancelled', async () => {
		const clientId = await setUpClient();
		const upcoming = await bookAndPay(clientId, '2031-06-02', false);

		expect(await deleteClientData(companyId, clientId, OWNER)).toBe('has_bookings');
		expect((await getClient(companyId, clientId))?.allergies).toBe(DETAILS.allergies);

		await setAppointmentStatus(companyId, upcoming, 'cancelled');
		expect(await deleteClientData(companyId, clientId, OWNER)).toBe('ok');
	});

	it('lets someone with the same details be imported as a new client', async () => {
		const details = { ...DETAILS, firstName: 'Unique', email: 'unique@example.test' };
		const clientId = await createClient(companyId, details);
		await deleteClientData(companyId, clientId, OWNER);

		expect((await importClients(companyId, [details])).imported).toBe(1);
	});

	it('records who deleted the client, without their details', async () => {
		const clientId = await setUpClient();
		await deleteClientData(companyId, clientId, OWNER);

		const [event] = await listAuditEvents(companyId, { targetId: clientId });

		expect(event).toMatchObject({ action: 'client_deleted', actorName: 'Olivia Owner' });
		expect(JSON.stringify(event)).not.toContain(DETAILS.firstName);
	});
});

describe('payment audit trail', () => {
	it('records who recorded and removed a payment, with the amount', async () => {
		const clientId = await setUpClient();
		const appointmentId = await bookAndPay(clientId);

		await removePayment(companyId, appointmentId, OWNER);

		const events = await listAuditEvents(companyId, { targetId: appointmentId });
		expect(events.map((event) => event.action).sort()).toEqual([
			'payment_recorded',
			'payment_removed'
		]);
		for (const event of events) {
			expect(event).toMatchObject({
				actorName: 'Olivia Owner',
				actorUserId: OWNER.id,
				details: { amountMinor: 4000, tipMinor: 0, currency: 'USD', methods: ['card'] }
			});
		}
	});

	it('records nothing when there was no payment to remove', async () => {
		const clientId = await setUpClient();
		const appointmentId = await bookAndPay(clientId, '2026-03-03', false);

		await removePayment(companyId, appointmentId, OWNER);

		expect(await listAuditEvents(companyId, { targetId: appointmentId })).toEqual([]);
	});

	it('keeps the name after the person’s account is gone', async () => {
		const clientId = await setUpClient();
		const leaver = { id: randomUUID(), name: 'Lee Leaver' };
		await db.insert(user).values({ ...leaver, email: `${leaver.id}@example.test` });
		await buildClientExport(companyId, clientId, leaver);

		await db.delete(user).where(eq(user.id, leaver.id));

		const [event] = await listAuditEvents(companyId, { targetId: clientId });
		expect(event).toMatchObject({ actorName: 'Lee Leaver', actorUserId: null });
	});
});
