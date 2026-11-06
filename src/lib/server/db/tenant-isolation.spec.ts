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
import { db } from './index';
import { company, invitation, location, membership, user } from './schema';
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
			await updateCompany(a.companyId, { name: 'Company A', currency: 'USD', locale: 'en-US' });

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
