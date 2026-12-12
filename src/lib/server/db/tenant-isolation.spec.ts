import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	createCompany,
	getLocation,
	getMembership,
	listLocations,
	setLocationActive,
	updateCompany,
	updateLocation
} from '#lib/server/company.ts';
import { defaultOpeningHours } from '#lib/opening-hours.ts';
import { removeMember } from '#lib/server/team.ts';
import { listReminders, setReminderSent } from '#lib/server/reminders.ts';
import { listAuditEvents } from '#lib/server/audit.ts';
import { takeEmail } from '#lib/server/email-limits.ts';
import { buildClientExport, deleteClientData } from '#lib/server/client-privacy.ts';
import { getReport } from '#lib/server/reports.ts';
import {
	completeAppointment,
	createAppointment,
	getAppointment,
	getCalendarData,
	listClientAppointments,
	removePayment,
	setAppointmentStatus,
	updateAppointment
} from '#lib/server/appointments.ts';
import {
	addFormulaNote,
	createClient,
	deleteFormulaNote,
	getClient,
	listClients,
	listFormulaNotes,
	setClientArchived,
	updateClient,
	updateFormulaNote
} from '#lib/server/clients.ts';
import {
	createService,
	getService,
	setServiceActive,
	updateService
} from '#lib/server/services.ts';
import {
	addStaffToLocation,
	addTimeOff,
	createStaff,
	getStaffDetail,
	removeTimeOff,
	setStaffServices,
	updateStaff,
	updateStaffHours
} from '#lib/server/staff.ts';
import { db } from './index';
import {
	appointment,
	appointmentService,
	auditEvent,
	automaticEmail,
	client,
	company,
	formulaNote,
	invitation,
	invitationLocation,
	location,
	membership,
	membershipLocation,
	payment,
	service,
	staff,
	staffLocationHours,
	staffService,
	staffTimeOff,
	user
} from './schema';
import { withTenant, withUser } from './tenant';

type Tenant = {
	companyId: string;
	userId: string;
	locationId: string;
	adminUserId: string;
	adminMembershipId: string;
	invitationId: string;
};

const createdUsers: string[] = [];

async function createUser(): Promise<string> {
	const id = randomUUID();
	await db.insert(user).values({ id, name: 'Test', email: `${id}@example.test` });
	createdUsers.push(id);
	return id;
}

async function createTenant(name: string): Promise<Tenant> {
	const userId = await createUser();
	const adminUserId = await createUser();
	const companyId = await createCompany(userId, {
		name,
		currency: 'USD',
		locale: 'en-US',
		locationName: `${name} main`,
		timeZone: 'UTC'
	});

	return withTenant(companyId, async (tx) => {
		const [firstLocation] = await tx.select().from(location);
		const [adminMembership] = await tx
			.insert(membership)
			.values({ companyId, userId: adminUserId, role: 'admin' })
			.returning();
		const [pending] = await tx
			.insert(invitation)
			.values({
				companyId,
				email: `invitee-${randomUUID()}@example.test`,
				tokenHash: randomUUID(),
				invitedByUserId: userId,
				expiresAt: new Date(Date.now() + 60_000)
			})
			.returning();

		return {
			companyId,
			userId,
			adminUserId,
			locationId: firstLocation!.id,
			adminMembershipId: adminMembership!.id,
			invitationId: pending!.id
		};
	});
}

/** Postgres error 42501: the row was rejected by a row-level security policy. */
async function expectRlsRejection(promise: Promise<unknown>) {
	await expect(promise).rejects.toMatchObject({ cause: { code: '42501' } });
}

describe('tenant isolation', () => {
	let a: Tenant;
	let b: Tenant;

	beforeAll(async () => {
		a = await createTenant('Company A');
		b = await createTenant('Company B');
	});

	afterAll(async () => {
		for (const { companyId } of [a, b]) {
			await withTenant(companyId, (tx) => tx.delete(company).where(eq(company.id, companyId)));
		}
		await db.delete(user).where(inArray(user.id, createdUsers));
	});

	describe('database role and policies', () => {
		it('connects as a role that row-level security applies to', async () => {
			const rows = await db.execute<{
				current_user: string;
				rolsuper: boolean;
				rolbypassrls: boolean;
			}>(sql`
				select current_user, rolsuper, rolbypassrls
				from pg_roles where rolname = current_user
			`);

			expect(rows[0]).toEqual({
				current_user: 'salon_app',
				rolsuper: false,
				rolbypassrls: false
			});
		});

		it('requires RLS and a policy on every tenant-owned table', async () => {
			// Fails as soon as a new table with company_id is added without protection.
			const rows = await db.execute<{ table_name: string; protected: boolean }>(sql`
				select c.relname as table_name,
					c.relrowsecurity and exists (
						select 1 from pg_policies p
						where p.schemaname = 'public' and p.tablename = c.relname
					) as protected
				from pg_class c
				join pg_namespace n on n.oid = c.relnamespace
				where n.nspname = 'public' and c.relkind = 'r' and (
					c.relname = 'company' or exists (
						select 1 from information_schema.columns col
						where col.table_schema = 'public'
							and col.table_name = c.relname
							and col.column_name = 'company_id'
					)
				)
			`);

			const names = rows.map((row) => row.table_name);
			expect(names).toEqual(
				expect.arrayContaining(['company', 'location', 'membership', 'invitation'])
			);
			expect(rows.filter((row) => !row.protected)).toEqual([]);
		});

		it('does not own any table, so it cannot alter or disable the policies', async () => {
			const rows = await db.execute(sql`
				select tablename from pg_tables
				where schemaname = 'public' and tableowner = current_user
			`);

			expect(rows).toEqual([]);
		});
	});

	describe('without a tenant context', () => {
		it.each([
			['company', company],
			['location', location],
			['membership', membership],
			['invitation', invitation]
		])('returns no %s rows', async (_name, table) => {
			expect(await db.select().from(table)).toEqual([]);
		});

		it('does not keep the context after a transaction ends', async () => {
			await withTenant(a.companyId, (tx) => tx.select().from(company));

			expect(await db.select().from(company)).toEqual([]);
		});
	});

	describe('reading', () => {
		it('shows a company only its own rows in every table', async () => {
			await withTenant(a.companyId, async (tx) => {
				expect((await tx.select().from(company)).map((row) => row.id)).toEqual([a.companyId]);
				expect((await tx.select().from(location)).map((row) => row.id)).toEqual([a.locationId]);
				expect((await tx.select().from(invitation)).map((row) => row.id)).toEqual([a.invitationId]);
				expect((await tx.select().from(membership)).map((row) => row.userId).sort()).toEqual(
					[a.userId, a.adminUserId].sort()
				);
			});
		});

		it('keeps simultaneous requests for different companies separate', async () => {
			const seen = await Promise.all(
				Array.from({ length: 40 }, (_, i) => {
					const tenant = i % 2 === 0 ? a : b;
					return withTenant(tenant.companyId, async (tx) => {
						const rows = await tx.select({ id: company.id }).from(company);
						return { expected: tenant.companyId, actual: rows.map((row) => row.id) };
					});
				})
			);

			for (const { expected, actual } of seen) expect(actual).toEqual([expected]);
		});
	});

	describe('writing to another company', () => {
		it('cannot update its rows', async () => {
			await withTenant(a.companyId, async (tx) => {
				expect(
					await tx
						.update(company)
						.set({ name: 'Hacked' })
						.where(eq(company.id, b.companyId))
						.returning()
				).toEqual([]);
				expect(
					await tx
						.update(location)
						.set({ name: 'Hacked' })
						.where(eq(location.id, b.locationId))
						.returning()
				).toEqual([]);
				expect(
					await tx
						.update(membership)
						.set({ role: 'owner' })
						.where(eq(membership.id, b.adminMembershipId))
						.returning()
				).toEqual([]);
			});

			await withTenant(b.companyId, async (tx) => {
				const [row] = await tx.select().from(company);
				expect(row?.name).toBe('Company B');
			});
		});

		it('cannot delete its rows', async () => {
			await withTenant(a.companyId, async (tx) => {
				expect(await tx.delete(company).where(eq(company.id, b.companyId)).returning()).toEqual([]);
				expect(await tx.delete(location).where(eq(location.id, b.locationId)).returning()).toEqual(
					[]
				);
				expect(
					await tx.delete(membership).where(eq(membership.id, b.adminMembershipId)).returning()
				).toEqual([]);
				expect(
					await tx.delete(invitation).where(eq(invitation.id, b.invitationId)).returning()
				).toEqual([]);
			});
		});

		it('cannot insert rows into it', async () => {
			const openingHours = defaultOpeningHours();

			await expectRlsRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(location).values({
						companyId: b.companyId,
						name: 'Hacked',
						timeZone: 'UTC',
						openingHours
					})
				)
			);
			await expectRlsRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(company).values({ name: 'Other', currency: 'USD', locale: 'en-US' })
				)
			);
		});

		it('cannot move its own row to another company', async () => {
			await expectRlsRejection(
				withTenant(a.companyId, (tx) =>
					tx.update(location).set({ companyId: b.companyId }).where(eq(location.id, a.locationId))
				)
			);
		});

		it('cannot add its own user to another company', async () => {
			const stranger = await createUser();

			await expectRlsRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(membership).values({ companyId: b.companyId, userId: stranger, role: 'owner' })
				)
			);
		});
	});

	describe('user context', () => {
		it('reads only that user’s membership and no other tenant data', async () => {
			await withUser(a.userId, async (tx) => {
				expect((await tx.select().from(membership)).map((row) => row.userId)).toEqual([a.userId]);
				expect(await tx.select().from(company)).toEqual([]);
				expect(await tx.select().from(location)).toEqual([]);
			});
		});

		it('cannot change that membership', async () => {
			await withUser(a.adminUserId, async (tx) => {
				expect(
					await tx
						.update(membership)
						.set({ role: 'owner' })
						.where(eq(membership.userId, a.adminUserId))
						.returning()
				).toEqual([]);
			});

			expect((await getMembership(a.adminUserId))?.role).toBe('admin');
		});
	});

	describe('app services', () => {
		it('treats another company’s location as not found', async () => {
			expect(await getLocation(a.companyId, b.locationId)).toBeNull();
			expect((await listLocations(a.companyId)).map((row) => row.id)).toEqual([a.locationId]);
		});

		it('does not update another company’s location', async () => {
			const updated = await updateLocation(a.companyId, b.locationId, {
				name: 'Hacked',
				address: '',
				phone: '',
				timeZone: 'UTC',
				openingHours: defaultOpeningHours()
			});

			expect(updated).toBe(false);
			expect((await getLocation(b.companyId, b.locationId))?.name).toBe('Company B main');
		});

		it('does not rename another company', async () => {
			await updateCompany(a.companyId, {
				name: 'Company A',
				currency: 'USD',
				locale: 'en-US',
				weekStart: 1
			});

			await withTenant(b.companyId, async (tx) => {
				const [row] = await tx.select().from(company);
				expect(row?.name).toBe('Company B');
			});
		});

		it('does not deactivate another company’s location', async () => {
			await setLocationActive(a.companyId, b.locationId, false);

			expect((await getLocation(b.companyId, b.locationId))?.isActive).toBe(true);
		});

		it('does not remove another company’s member', async () => {
			await removeMember(a.companyId, b.adminMembershipId);

			expect(await getMembership(b.adminUserId)).toMatchObject({ companyId: b.companyId });
		});
	});
});

/** Postgres error 23503: the database rejected a reference to a row in another company. */
async function expectForeignKeyRejection(promise: Promise<unknown>) {
	await expect(promise).rejects.toMatchObject({ cause: { code: '23503' } });
}

const serviceInput = { name: 'Cut', category: 'Cuts', priceMinor: 1000, durationMinutes: 30 };

async function createStaffData(tenant: Tenant) {
	await createService(tenant.companyId, serviceInput);
	const staffId = await createStaff(tenant.companyId, {
		name: 'Stylist',
		title: '',
		email: '',
		phone: ''
	});
	const [row] = await withTenant(tenant.companyId, (tx) => tx.select().from(service));
	const serviceId = row!.id;

	await setStaffServices(tenant.companyId, staffId, [serviceId]);
	await addStaffToLocation(tenant.companyId, staffId, tenant.locationId);
	await addTimeOff(tenant.companyId, staffId, {
		startDate: '2026-12-24',
		endDate: '2026-12-26',
		startTime: null,
		endTime: null,
		note: 'Private note'
	});
	const detail = await getStaffDetail(tenant.companyId, staffId);

	return { ...tenant, staffId, serviceId, timeOffId: detail!.timeOff[0]!.id };
}

describe('services and staff isolation', () => {
	let a: Awaited<ReturnType<typeof createStaffData>>;
	let b: Awaited<ReturnType<typeof createStaffData>>;

	beforeAll(async () => {
		a = await createStaffData(await createTenant('Company A'));
		b = await createStaffData(await createTenant('Company B'));
	});

	afterAll(async () => {
		for (const { companyId } of [a, b]) {
			await withTenant(companyId, (tx) => tx.delete(company).where(eq(company.id, companyId)));
		}
		await db.delete(user).where(inArray(user.id, createdUsers));
	});

	it.each([
		['service', service],
		['staff', staff],
		['staff_service', staffService],
		['staff_location_hours', staffLocationHours],
		['staff_time_off', staffTimeOff]
	])('returns no %s rows without a tenant context', async (_name, table) => {
		expect(await db.select().from(table)).toEqual([]);
	});

	it('shows a company only its own rows', async () => {
		await withTenant(a.companyId, async (tx) => {
			expect((await tx.select().from(service)).map((row) => row.id)).toEqual([a.serviceId]);
			expect((await tx.select().from(staff)).map((row) => row.id)).toEqual([a.staffId]);
			expect((await tx.select().from(staffService)).map((row) => row.staffId)).toEqual([a.staffId]);
			expect((await tx.select().from(staffLocationHours)).map((row) => row.staffId)).toEqual([
				a.staffId
			]);
			expect((await tx.select().from(staffTimeOff)).map((row) => row.id)).toEqual([a.timeOffId]);
		});
	});

	it('cannot change or delete another company’s rows directly', async () => {
		await withTenant(a.companyId, async (tx) => {
			expect(
				await tx
					.update(service)
					.set({ priceMinor: 1 })
					.where(eq(service.id, b.serviceId))
					.returning()
			).toEqual([]);
			expect(await tx.delete(staff).where(eq(staff.id, b.staffId)).returning()).toEqual([]);
			expect(
				await tx.delete(staffTimeOff).where(eq(staffTimeOff.id, b.timeOffId)).returning()
			).toEqual([]);
			expect(
				await tx.delete(staffService).where(eq(staffService.staffId, b.staffId)).returning()
			).toEqual([]);
			expect(
				await tx
					.delete(staffLocationHours)
					.where(eq(staffLocationHours.staffId, b.staffId))
					.returning()
			).toEqual([]);
		});

		expect((await getService(b.companyId, b.serviceId))?.priceMinor).toBe(1000);
		const detail = await getStaffDetail(b.companyId, b.staffId);
		expect(detail?.serviceIds).toEqual([b.serviceId]);
		expect(detail?.hours).toHaveLength(1);
		expect(detail?.timeOff).toHaveLength(1);
	});

	it('cannot insert rows that claim to belong to another company', async () => {
		await expectRlsRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(service).values({ companyId: b.companyId, ...serviceInput })
			)
		);
		await expectRlsRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(staff).values({ companyId: b.companyId, name: 'X' })
			)
		);
	});

	// Foreign key checks ignore row-level security, so only composite keys stop these.
	describe('links between companies', () => {
		it('rejects assigning another company’s service to own staff', async () => {
			await expectForeignKeyRejection(
				withTenant(a.companyId, (tx) =>
					tx
						.insert(staffService)
						.values({ companyId: a.companyId, staffId: a.staffId, serviceId: b.serviceId })
				)
			);
		});

		it('rejects assigning own staff to another company’s location', async () => {
			await expectForeignKeyRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(staffLocationHours).values({
						companyId: a.companyId,
						staffId: a.staffId,
						locationId: b.locationId,
						hours: defaultOpeningHours()
					})
				)
			);
		});

		it('rejects a stylist login or invitation for another company’s staff', async () => {
			const stylist = await createUser();
			await expectForeignKeyRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(membership).values({
						companyId: a.companyId,
						userId: stylist,
						role: 'stylist',
						staffId: b.staffId
					})
				)
			);
			await expectForeignKeyRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(invitation).values({
						companyId: a.companyId,
						email: `stylist-${randomUUID()}@example.test`,
						role: 'stylist',
						staffId: b.staffId,
						tokenHash: randomUUID(),
						invitedByUserId: a.userId,
						expiresAt: new Date(Date.now() + 60_000)
					})
				)
			);
		});

		it('links a stylist login to a staff record, and only a stylist’s', async () => {
			const someone = await createUser();
			await expect(
				withTenant(a.companyId, (tx) =>
					tx.insert(membership).values({ companyId: a.companyId, userId: someone, role: 'stylist' })
				)
			).rejects.toThrow();
			await expect(
				withTenant(a.companyId, (tx) =>
					tx
						.insert(membership)
						.values({ companyId: a.companyId, userId: someone, role: 'admin', staffId: a.staffId })
				)
			).rejects.toThrow();
		});

		it('rejects time off for another company’s staff', async () => {
			await expectForeignKeyRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(staffTimeOff).values({
						companyId: a.companyId,
						staffId: b.staffId,
						startDate: '2026-01-01',
						endDate: '2026-01-02'
					})
				)
			);
		});
	});

	describe('app services', () => {
		it('treats another company’s records as not found', async () => {
			expect(await getService(a.companyId, b.serviceId)).toBeNull();
			expect(await getStaffDetail(a.companyId, b.staffId)).toBeNull();
		});

		it('reports failure when updating another company’s records', async () => {
			expect(await updateService(a.companyId, b.serviceId, serviceInput)).toBe(false);
			expect(await setServiceActive(a.companyId, b.serviceId, false)).toBe(false);
			expect(
				await updateStaff(a.companyId, b.staffId, { name: 'X', title: '', email: '', phone: '' })
			).toBe(false);
			expect(
				await updateStaffHours(a.companyId, b.staffId, b.locationId, defaultOpeningHours())
			).toBe(false);
		});

		it('refuses to link staff to another company’s records', async () => {
			expect(await setStaffServices(a.companyId, a.staffId, [b.serviceId])).toBe(false);
			expect(await setStaffServices(a.companyId, b.staffId, [a.serviceId])).toBe(false);
			expect(await addStaffToLocation(a.companyId, a.staffId, b.locationId)).toBe(false);
			expect(await addStaffToLocation(a.companyId, b.staffId, a.locationId)).toBe(false);
			expect(
				await addTimeOff(a.companyId, b.staffId, {
					startDate: '2026-01-01',
					endDate: '2026-01-01',
					startTime: null,
					endTime: null,
					note: ''
				})
			).toBe(false);

			expect((await getStaffDetail(a.companyId, a.staffId))?.serviceIds).toEqual([a.serviceId]);
		});

		it('does not remove another company’s time off', async () => {
			await removeTimeOff(a.companyId, b.staffId, b.timeOffId);

			expect((await getStaffDetail(b.companyId, b.staffId))?.timeOff).toHaveLength(1);
		});
	});
});

describe('staff and service rules', () => {
	it('replaces the services someone performs, keeping them when a later ID is invalid', async () => {
		const tenant = await createStaffData(await createTenant('Rules'));
		await createService(tenant.companyId, { ...serviceInput, name: 'Colour' });
		const services = await withTenant(tenant.companyId, (tx) => tx.select().from(service));
		const colour = services.find((row) => row.name === 'Colour')!;

		expect(await setStaffServices(tenant.companyId, tenant.staffId, [colour.id, colour.id])).toBe(
			true
		);
		expect((await getStaffDetail(tenant.companyId, tenant.staffId))?.serviceIds).toEqual([
			colour.id
		]);

		expect(await setStaffServices(tenant.companyId, tenant.staffId, [randomUUID()])).toBe(false);
		expect((await getStaffDetail(tenant.companyId, tenant.staffId))?.serviceIds).toEqual([
			colour.id
		]);

		expect(await setStaffServices(tenant.companyId, tenant.staffId, [])).toBe(true);
		expect((await getStaffDetail(tenant.companyId, tenant.staffId))?.serviceIds).toEqual([]);

		await withTenant(tenant.companyId, (tx) =>
			tx.delete(company).where(eq(company.id, tenant.companyId))
		);
	});

	it('does not assign staff to a deactivated location, and keeps custom hours on re-adding', async () => {
		const tenant = await createStaffData(await createTenant('Hours'));
		const hours = { ...defaultOpeningHours(), mon: { open: '11:00', close: '12:00' } };
		await updateStaffHours(tenant.companyId, tenant.staffId, tenant.locationId, hours);

		await addStaffToLocation(tenant.companyId, tenant.staffId, tenant.locationId);
		const detail = await getStaffDetail(tenant.companyId, tenant.staffId);
		expect(detail?.hours[0]?.hours.mon).toEqual({ open: '11:00', close: '12:00' });

		const [inactive] = await withTenant(tenant.companyId, (tx) =>
			tx
				.insert(location)
				.values({
					companyId: tenant.companyId,
					name: 'Closed',
					timeZone: 'UTC',
					openingHours: defaultOpeningHours(),
					isActive: false
				})
				.returning()
		);
		expect(await addStaffToLocation(tenant.companyId, tenant.staffId, inactive!.id)).toBe(false);

		await withTenant(tenant.companyId, (tx) =>
			tx.delete(company).where(eq(company.id, tenant.companyId))
		);
	});

	it('starts weeks on the locale’s usual day, until the owner changes it', async () => {
		const tenant = await createTenant('Weeks');
		const weekStart = async () =>
			(await withTenant(tenant.companyId, (tx) => tx.select().from(company)))[0]?.weekStart;

		// createTenant uses en-US, where weeks start on Sunday.
		expect(await weekStart()).toBe(7);

		await updateCompany(tenant.companyId, {
			name: 'Weeks',
			currency: 'USD',
			locale: 'en-US',
			weekStart: 1
		});
		expect(await weekStart()).toBe(1);

		await expect(
			withTenant(tenant.companyId, (tx) => tx.update(company).set({ weekStart: 3 }))
		).rejects.toThrow();

		await withTenant(tenant.companyId, (tx) =>
			tx.delete(company).where(eq(company.id, tenant.companyId))
		);
	});

	it('locks the currency once a service exists', async () => {
		const tenant = await createTenant('Currency');
		const settings = { name: 'Currency', locale: 'en-US', weekStart: 1 };

		expect(await updateCompany(tenant.companyId, { ...settings, currency: 'EUR' })).toBe(true);

		await createService(tenant.companyId, serviceInput);

		expect(await updateCompany(tenant.companyId, { ...settings, currency: 'JPY' })).toBe(false);
		expect(await updateCompany(tenant.companyId, { ...settings, currency: 'EUR' })).toBe(true);

		await withTenant(tenant.companyId, (tx) =>
			tx.delete(company).where(eq(company.id, tenant.companyId))
		);
	});

	it('enforces price and date rules in the database as a last resort', async () => {
		const tenant = await createStaffData(await createTenant('Checks'));

		await expect(
			withTenant(tenant.companyId, (tx) =>
				tx.insert(service).values({ companyId: tenant.companyId, ...serviceInput, priceMinor: -1 })
			)
		).rejects.toMatchObject({ cause: { code: '23514' } });
		await expect(
			withTenant(tenant.companyId, (tx) =>
				tx.insert(staffTimeOff).values({
					companyId: tenant.companyId,
					staffId: tenant.staffId,
					startDate: '2026-02-02',
					endDate: '2026-02-01'
				})
			)
		).rejects.toMatchObject({ cause: { code: '23514' } });

		// Part-day time off needs both times, one day, and an end after its start.
		const partDay = { companyId: tenant.companyId, staffId: tenant.staffId };
		for (const times of [
			{ startDate: '2026-02-02', endDate: '2026-02-02', startTime: '14:00' },
			{ startDate: '2026-02-02', endDate: '2026-02-03', startTime: '14:00', endTime: '17:00' },
			{ startDate: '2026-02-02', endDate: '2026-02-02', startTime: '17:00', endTime: '14:00' }
		]) {
			await expect(
				withTenant(tenant.companyId, (tx) =>
					tx.insert(staffTimeOff).values({ ...partDay, ...times })
				)
			).rejects.toMatchObject({ cause: { code: '23514' } });
		}

		await withTenant(tenant.companyId, (tx) =>
			tx.delete(company).where(eq(company.id, tenant.companyId))
		);
	});
});

describe('clients and formula notes isolation', () => {
	let a: Awaited<ReturnType<typeof createClientData>>;
	let b: Awaited<ReturnType<typeof createClientData>>;

	const input = {
		firstName: 'Secret',
		lastName: 'Client',
		email: 'secret@example.test',
		phone: '555 0100',
		preferences: '',
		allergies: 'Peroxide'
	};

	async function createClientData(tenant: Tenant) {
		const staffId = await createStaff(tenant.companyId, {
			name: 'Stylist',
			title: '',
			email: '',
			phone: ''
		});
		const clientId = await createClient(tenant.companyId, input);
		await addFormulaNote(tenant.companyId, clientId, {
			visitDate: '2026-01-01',
			staffId,
			formula: '7N',
			notes: ''
		});
		const [note] = await listFormulaNotes(tenant.companyId, clientId);
		return { ...tenant, staffId, clientId, noteId: note!.id };
	}

	beforeAll(async () => {
		a = await createClientData(await createTenant('Company A'));
		b = await createClientData(await createTenant('Company B'));
	});

	afterAll(async () => {
		for (const { companyId } of [a, b]) {
			await withTenant(companyId, (tx) => tx.delete(company).where(eq(company.id, companyId)));
		}
	});

	it.each([
		['client', client],
		['formula_note', formulaNote]
	])('returns no %s rows without a tenant context', async (_name, table) => {
		expect(await db.select().from(table)).toEqual([]);
	});

	it('shows a company only its own clients and notes', async () => {
		await withTenant(a.companyId, async (tx) => {
			expect((await tx.select().from(client)).map((row) => row.id)).toEqual([a.clientId]);
			expect((await tx.select().from(formulaNote)).map((row) => row.id)).toEqual([a.noteId]);
		});
	});

	it('does not find another company’s clients through search', async () => {
		const { rows } = await listClients(a.companyId, { query: 'secret' });

		expect(rows.map((row) => row.id)).toEqual([a.clientId]);
	});

	it('cannot change or delete another company’s rows directly', async () => {
		await withTenant(a.companyId, async (tx) => {
			expect(
				await tx.update(client).set({ allergies: '' }).where(eq(client.id, b.clientId)).returning()
			).toEqual([]);
			expect(await tx.delete(client).where(eq(client.id, b.clientId)).returning()).toEqual([]);
			expect(await tx.delete(formulaNote).where(eq(formulaNote.id, b.noteId)).returning()).toEqual(
				[]
			);
		});

		expect((await getClient(b.companyId, b.clientId))?.allergies).toBe('Peroxide');
		expect(await listFormulaNotes(b.companyId, b.clientId)).toHaveLength(1);
	});

	it('cannot insert a client into another company', async () => {
		await expectRlsRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(client).values({ companyId: b.companyId, firstName: 'X' })
			)
		);
	});

	it('rejects notes linking to another company’s client or stylist', async () => {
		await expectForeignKeyRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(formulaNote).values({
					companyId: a.companyId,
					clientId: b.clientId,
					visitDate: '2026-01-01'
				})
			)
		);
		await expectForeignKeyRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(formulaNote).values({
					companyId: a.companyId,
					clientId: a.clientId,
					staffId: b.staffId,
					visitDate: '2026-01-01'
				})
			)
		);
	});

	it('treats another company’s client as not found in app services', async () => {
		const note = { visitDate: '2026-01-01', staffId: '', formula: 'X', notes: '' };

		expect(await getClient(a.companyId, b.clientId)).toBeNull();
		expect(await updateClient(a.companyId, b.clientId, input)).toBe(false);
		expect(await setClientArchived(a.companyId, b.clientId, true)).toBe(false);
		expect(await addFormulaNote(a.companyId, b.clientId, note)).toBe(false);
		expect(await addFormulaNote(a.companyId, a.clientId, { ...note, staffId: b.staffId })).toBe(
			false
		);
		expect(await listFormulaNotes(a.companyId, b.clientId)).toEqual([]);

		expect(await updateFormulaNote(a.companyId, b.clientId, b.noteId, note)).toBe(false);
		// Their note under our own client, and their stylist on our note, are refused too.
		expect(await updateFormulaNote(a.companyId, a.clientId, b.noteId, note)).toBe(false);
		expect(
			await updateFormulaNote(a.companyId, a.clientId, a.noteId, { ...note, staffId: b.staffId })
		).toBe(false);

		await deleteFormulaNote(a.companyId, b.clientId, b.noteId);
		expect(await listFormulaNotes(b.companyId, b.clientId)).toMatchObject([{ formula: '7N' }]);
		expect(await listFormulaNotes(a.companyId, a.clientId)).toMatchObject([{ formula: '7N' }]);
		expect((await getClient(b.companyId, b.clientId))?.archivedAt).toBeNull();
	});
});

describe('appointments isolation', () => {
	type Booked = Awaited<ReturnType<typeof createBooked>>;
	let a: Booked;
	let b: Booked;

	const DATE = '2030-01-07';

	async function createBooked(tenant: Tenant) {
		await createService(tenant.companyId, serviceInput);
		const [row] = await withTenant(tenant.companyId, (tx) => tx.select().from(service));
		const serviceId = row!.id;
		const staffId = await createStaff(tenant.companyId, {
			name: 'Stylist',
			title: '',
			email: '',
			phone: ''
		});
		const clientId = await createClient(tenant.companyId, {
			firstName: 'Secret',
			lastName: 'Client',
			email: '',
			phone: '',
			preferences: '',
			allergies: ''
		});

		const booking = {
			client: { id: clientId },
			staffId,
			serviceIds: [serviceId],
			date: DATE,
			time: '10:00',
			notes: '',
			confirmed: true
		};
		const result = await createAppointment(tenant.companyId, tenant.locationId, booking);
		if (result.status !== 'saved') throw new Error(result.status);

		return { ...tenant, serviceId, staffId, clientId, booking, appointmentId: result.id };
	}

	beforeAll(async () => {
		a = await createBooked(await createTenant('Company A'));
		b = await createBooked(await createTenant('Company B'));
	});

	afterAll(async () => {
		for (const { companyId } of [a, b]) {
			await withTenant(companyId, (tx) => tx.delete(company).where(eq(company.id, companyId)));
		}
	});

	it.each([
		['appointment', appointment],
		['appointment_service', appointmentService]
	])('returns no %s rows without a tenant context', async (_name, table) => {
		expect(await db.select().from(table)).toEqual([]);
	});

	it('shows a company only its own appointments', async () => {
		await withTenant(a.companyId, async (tx) => {
			expect((await tx.select().from(appointment)).map((row) => row.id)).toEqual([a.appointmentId]);
			expect((await tx.select().from(appointmentService)).map((row) => row.appointmentId)).toEqual([
				a.appointmentId
			]);
		});
	});

	it('cannot change or delete another company’s appointments directly', async () => {
		await withTenant(a.companyId, async (tx) => {
			expect(
				await tx
					.update(appointment)
					.set({ status: 'cancelled' })
					.where(eq(appointment.id, b.appointmentId))
					.returning()
			).toEqual([]);
			expect(
				await tx.delete(appointment).where(eq(appointment.id, b.appointmentId)).returning()
			).toEqual([]);
			expect(
				await tx
					.delete(appointmentService)
					.where(eq(appointmentService.appointmentId, b.appointmentId))
					.returning()
			).toEqual([]);
		});

		expect((await getAppointment(b.companyId, b.appointmentId))?.status).toBe('booked');
	});

	it('cannot insert an appointment into another company', async () => {
		await expectRlsRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(appointment).values({
					companyId: b.companyId,
					locationId: b.locationId,
					clientId: b.clientId,
					staffId: b.staffId,
					startsAt: new Date('2031-01-01T10:00:00Z'),
					endsAt: new Date('2031-01-01T11:00:00Z')
				})
			)
		);
	});

	describe('links between companies', () => {
		const slot = {
			startsAt: new Date('2031-01-01T10:00:00Z'),
			endsAt: new Date('2031-01-01T11:00:00Z')
		};

		it.each([
			['location', { locationId: () => b.locationId }],
			['client', { clientId: () => b.clientId }],
			['stylist', { staffId: () => b.staffId }]
		])('rejects an appointment using another company’s %s', async (_name, override) => {
			const [key, value] = Object.entries(override)[0] as [string, () => string];

			await expectForeignKeyRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(appointment).values({
						companyId: a.companyId,
						locationId: a.locationId,
						clientId: a.clientId,
						staffId: a.staffId,
						...slot,
						[key]: value()
					})
				)
			);
		});

		it('rejects another company’s service on an appointment', async () => {
			await expectForeignKeyRejection(
				withTenant(a.companyId, (tx) =>
					tx.insert(appointmentService).values({
						companyId: a.companyId,
						appointmentId: a.appointmentId,
						serviceId: b.serviceId,
						priceMinor: 1,
						durationMinutes: 5
					})
				)
			);
		});
	});

	describe('app services', () => {
		it('treats another company’s appointment as not found', async () => {
			expect(await getAppointment(a.companyId, b.appointmentId)).toBeNull();
			expect(await setAppointmentStatus(a.companyId, b.appointmentId, 'cancelled')).toBe(
				'not_found'
			);
			expect((await updateAppointment(a.companyId, b.appointmentId, b.booking)).status).toBe(
				'invalid'
			);
			expect(await listClientAppointments(a.companyId, b.clientId)).toEqual([]);
		});

		it('refuses bookings using another company’s records', async () => {
			const attempt = (changes: object) =>
				createAppointment(a.companyId, a.locationId, { ...a.booking, time: '15:00', ...changes });

			expect((await attempt({ staffId: b.staffId })).status).toBe('invalid');
			expect((await attempt({ serviceIds: [b.serviceId] })).status).toBe('invalid');
			expect((await attempt({ client: { id: b.clientId } })).status).toBe('invalid');
			expect(
				(await createAppointment(a.companyId, b.locationId, { ...a.booking, time: '15:00' })).status
			).toBe('invalid');
		});

		it('keeps reminders to the company’s own appointments', async () => {
			expect(await setReminderSent(a.companyId, b.appointmentId, true)).toBe(false);

			const theirs = await listReminders(b.companyId, DATE, null);
			expect(theirs.find((row) => row.id === b.appointmentId)?.reminderSentAt).toBeNull();
			expect((await listReminders(a.companyId, DATE, null)).map((row) => row.id)).toEqual([
				a.appointmentId
			]);
		});

		it('shows nothing on a calendar for another company’s location', async () => {
			const { appointments, assigned } = await getCalendarData(a.companyId, b.locationId, {
				start: new Date('2030-01-01T00:00:00Z'),
				end: new Date('2030-02-01T00:00:00Z'),
				firstDate: '2030-01-01',
				lastDate: '2030-02-01'
			});

			expect(appointments).toEqual([]);
			expect(assigned).toEqual([]);
		});
	});
});

describe('payments and reports isolation', () => {
	const DATE = '2026-01-12';
	let a: Awaited<ReturnType<typeof createPaid>>;
	let b: Awaited<ReturnType<typeof createPaid>>;

	async function createPaid(tenant: Tenant, amountMinor: number) {
		await createService(tenant.companyId, serviceInput);
		const [row] = await withTenant(tenant.companyId, (tx) => tx.select().from(service));
		const staffId = await createStaff(tenant.companyId, {
			name: 'Stylist',
			title: '',
			email: '',
			phone: ''
		});
		const clientId = await createClient(tenant.companyId, {
			firstName: 'Client',
			lastName: '',
			email: '',
			phone: '',
			preferences: '',
			allergies: ''
		});
		const booking = {
			client: { id: clientId },
			staffId,
			serviceIds: [row!.id],
			date: DATE,
			time: '10:00',
			notes: '',
			confirmed: true
		};
		const result = await createAppointment(tenant.companyId, tenant.locationId, booking);
		if (result.status !== 'saved') throw new Error(result.status);
		await completeAppointment(tenant.companyId, result.id, [{ amountMinor, method: 'card' }]);

		const unpaid = await createAppointment(tenant.companyId, tenant.locationId, {
			...booking,
			time: '12:00'
		});
		if (unpaid.status !== 'saved') throw new Error(unpaid.status);

		return { ...tenant, appointmentId: result.id, unpaidId: unpaid.id };
	}

	beforeAll(async () => {
		a = await createPaid(await createTenant('Company A'), 1000);
		b = await createPaid(await createTenant('Company B'), 2500);
	});

	afterAll(async () => {
		for (const { companyId } of [a, b]) {
			await withTenant(companyId, (tx) => tx.delete(company).where(eq(company.id, companyId)));
		}
	});

	it('returns no payments without a tenant context', async () => {
		expect(await db.select().from(payment)).toEqual([]);
	});

	it('cannot read, change or delete another company’s payments', async () => {
		await withTenant(a.companyId, async (tx) => {
			expect((await tx.select().from(payment)).map((row) => row.appointmentId)).toEqual([
				a.appointmentId
			]);
			expect(
				await tx
					.update(payment)
					.set({ amountMinor: 1 })
					.where(eq(payment.appointmentId, b.appointmentId))
					.returning()
			).toEqual([]);
			expect(
				await tx.delete(payment).where(eq(payment.appointmentId, b.appointmentId)).returning()
			).toEqual([]);
		});

		await removePayment(a.companyId, b.appointmentId);
		expect((await getAppointment(b.companyId, b.appointmentId))?.payment?.amountMinor).toBe(2500);
	});

	it('rejects a payment for another company’s appointment', async () => {
		await expectForeignKeyRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(payment).values({
					companyId: a.companyId,
					appointmentId: b.unpaidId,
					amountMinor: 1,
					currency: 'USD',
					method: 'cash'
				})
			)
		);
		await expectRlsRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(payment).values({
					companyId: b.companyId,
					appointmentId: b.unpaidId,
					amountMinor: 1,
					currency: 'USD',
					method: 'cash'
				})
			)
		);
	});

	it('won’t complete another company’s appointment', async () => {
		expect(
			await completeAppointment(a.companyId, b.appointmentId, [{ amountMinor: 1, method: 'card' }])
		).toBe('not_found');
	});

	it('reports only count the company’s own revenue', async () => {
		const report = await getReport(a.companyId, { from: DATE, to: DATE, locationId: null });

		expect(report.totals.revenueMinor).toBe(1000);
		expect(report.byLocation.map((row) => row.id)).toEqual([a.locationId]);
	});

	it('reports nothing when filtered to another company’s location', async () => {
		const report = await getReport(a.companyId, { from: DATE, to: DATE, locationId: b.locationId });

		expect(report.totals.revenueMinor).toBe(0);
		expect(report.byStylist).toEqual([]);
	});
});

describe('audit log and client privacy isolation', () => {
	let a: Tenant & { clientId: string };
	let b: Tenant & { clientId: string };
	const actor = { id: null as unknown as string, name: 'Owner' };

	async function create(tenant: Tenant) {
		const clientId = await createClient(tenant.companyId, {
			firstName: 'Secret',
			lastName: 'Person',
			email: 'secret@example.test',
			phone: '',
			preferences: '',
			allergies: 'Peroxide'
		});
		return { ...tenant, clientId };
	}

	beforeAll(async () => {
		a = await create(await createTenant('Company A'));
		b = await create(await createTenant('Company B'));
		await buildClientExport(b.companyId, b.clientId, actor);
	});

	afterAll(async () => {
		for (const { companyId } of [a, b]) {
			await withTenant(companyId, (tx) => tx.delete(company).where(eq(company.id, companyId)));
		}
	});

	it('returns no audit rows without a tenant context', async () => {
		expect(await db.select().from(auditEvent)).toEqual([]);
	});

	it('hides another company’s audit events', async () => {
		expect(await listAuditEvents(a.companyId)).toEqual([]);
		expect(await listAuditEvents(b.companyId)).toHaveLength(1);
		expect(await listAuditEvents(a.companyId, { targetId: b.clientId })).toEqual([]);
	});

	it('cannot add an audit event to another company', async () => {
		await expectRlsRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(auditEvent).values({
					companyId: b.companyId,
					actorName: 'Forged',
					action: 'client_deleted',
					targetId: b.clientId
				})
			)
		);
	});

	it('can’t change or delete the company’s own audit events', async () => {
		await expect(
			withTenant(b.companyId, (tx) => tx.update(auditEvent).set({ actorName: 'Someone else' }))
		).rejects.toMatchObject({ cause: { code: '42501' } });
		await expect(withTenant(b.companyId, (tx) => tx.delete(auditEvent))).rejects.toMatchObject({
			cause: { code: '42501' }
		});
	});

	it('can’t export or delete another company’s client', async () => {
		expect(await buildClientExport(a.companyId, b.clientId, actor)).toBeNull();
		expect(await deleteClientData(a.companyId, b.clientId, actor)).toBe('not_found');
		expect((await getClient(b.companyId, b.clientId))?.allergies).toBe('Peroxide');
	});
});

describe('stylist colours', () => {
	it('gives each new stylist the next colour, so the first eight all differ', async () => {
		const tenant = await createTenant('Colours');
		const profile = { title: '', email: '', phone: '' };

		for (let index = 0; index < 9; index += 1) {
			await createStaff(tenant.companyId, { name: `Stylist ${index}`, ...profile });
		}

		const rows = await withTenant(tenant.companyId, (tx) =>
			tx.select({ name: staff.name, colorIndex: staff.colorIndex }).from(staff)
		);
		const byName = new Map(rows.map((row) => [row.name, row.colorIndex]));
		expect(Array.from({ length: 9 }, (_, index) => byName.get(`Stylist ${index}`))).toEqual([
			0, 1, 2, 3, 4, 5, 6, 7, 0
		]);

		await withTenant(tenant.companyId, (tx) =>
			tx.delete(company).where(eq(company.id, tenant.companyId))
		);
	});
});

describe('manager locations isolation', () => {
	let a: Tenant;
	let b: Tenant;
	let managerId: string;

	beforeAll(async () => {
		a = await createTenant('Managed A');
		b = await createTenant('Managed B');
		const person = await createUser();
		const [joined] = await withTenant(a.companyId, (tx) =>
			tx
				.insert(membership)
				.values({ companyId: a.companyId, userId: person, role: 'manager' })
				.returning()
		);
		managerId = joined!.id;
		await withTenant(a.companyId, (tx) =>
			tx
				.insert(membershipLocation)
				.values({ companyId: a.companyId, membershipId: managerId, locationId: a.locationId })
		);
	});

	afterAll(async () => {
		for (const { companyId } of [a, b]) {
			await withTenant(companyId, (tx) => tx.delete(company).where(eq(company.id, companyId)));
		}
		await db.delete(user).where(inArray(user.id, createdUsers));
	});

	it.each([
		['membership_location', membershipLocation],
		['invitation_location', invitationLocation]
	])('returns no %s rows without a tenant context', async (_name, table) => {
		expect(await db.select().from(table)).toEqual([]);
	});

	it('hides a company’s manager locations from another company', async () => {
		await withTenant(b.companyId, async (tx) => {
			expect(await tx.select().from(membershipLocation)).toEqual([]);
		});
	});

	it('rejects giving a manager another company’s location', async () => {
		await expectForeignKeyRejection(
			withTenant(a.companyId, (tx) =>
				tx
					.insert(membershipLocation)
					.values({ companyId: a.companyId, membershipId: managerId, locationId: b.locationId })
			)
		);
		await expectForeignKeyRejection(
			withTenant(a.companyId, (tx) =>
				tx.insert(invitationLocation).values({
					companyId: a.companyId,
					invitationId: a.invitationId,
					locationId: b.locationId
				})
			)
		);
	});

	it('rejects linking a location to another company’s manager or invitation', async () => {
		await expectForeignKeyRejection(
			withTenant(b.companyId, (tx) =>
				tx
					.insert(membershipLocation)
					.values({ companyId: b.companyId, membershipId: managerId, locationId: b.locationId })
			)
		);
		await expectForeignKeyRejection(
			withTenant(b.companyId, (tx) =>
				tx.insert(invitationLocation).values({
					companyId: b.companyId,
					invitationId: a.invitationId,
					locationId: b.locationId
				})
			)
		);
	});
});

describe('email limits isolation', () => {
	let a: Tenant;
	let b: Tenant;

	beforeAll(async () => {
		a = await createTenant('Company A');
		b = await createTenant('Company B');
		await takeEmail(b.companyId, 'shared@example.test');
	});

	afterAll(async () => {
		for (const { companyId } of [a, b]) {
			await withTenant(companyId, (tx) => tx.delete(company).where(eq(company.id, companyId)));
		}
	});

	it('returns no rows without a tenant context, or to another company', async () => {
		expect(await db.select().from(automaticEmail)).toEqual([]);
		expect(await withTenant(a.companyId, (tx) => tx.select().from(automaticEmail))).toEqual([]);
		expect(await withTenant(b.companyId, (tx) => tx.select().from(automaticEmail))).toHaveLength(1);
	});

	it('cannot add to or clear another company’s count', async () => {
		await expectRlsRejection(
			withTenant(a.companyId, (tx) =>
				tx
					.insert(automaticEmail)
					.values({ companyId: b.companyId, recipientKey: 'forged', sentAt: new Date() })
			)
		);
		await withTenant(a.companyId, (tx) => tx.delete(automaticEmail));
		expect(await withTenant(b.companyId, (tx) => tx.select().from(automaticEmail))).toHaveLength(1);
	});
});
