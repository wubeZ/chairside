import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
	createCompany,
	createLocation,
	getMembership,
	listLocations
} from '#lib/server/company.ts';
import { defaultOpeningHours } from '#lib/opening-hours.ts';
import { createStaff, setStaffActive } from '#lib/server/staff.ts';
import { db } from '#lib/server/db/index.ts';
import { listAuditEvents } from '#lib/server/audit.ts';
import { company, invitation, session, twoFactor, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import {
	acceptInvitation,
	findInvitation,
	invite,
	setManagerLocations,
	listPendingInvitations,
	removeMember,
	resetTwoFactor,
	revokeInvitation,
	listMembers
} from './team';

const sent = vi.hoisted(() => [] as { to: string; text: string }[]);

const emailSetUp = vi.hoisted(() => ({ value: true }));

vi.mock('#lib/server/email.ts', () => ({
	canSendEmail: () => emailSetUp.value,
	sendEmail: async (email: { to: string; text: string }) => {
		sent.push(email);
	}
}));

const asAdmin = (email: string) => ({
	email,
	role: 'admin' as const,
	staffId: null,
	locationIds: []
});

const createdUsers: string[] = [];
const createdCompanies: string[] = [];

async function createUser() {
	const id = randomUUID();
	const email = `${id}@example.test`;
	await db.insert(user).values({ id, name: 'Test', email });
	createdUsers.push(id);
	return { id, email };
}

async function createOwnerCompany() {
	const owner = await createUser();
	const companyId = await createCompany(owner.id, {
		name: 'Salon',
		currency: 'USD',
		locale: 'en-US',
		locationName: 'Main',
		timeZone: 'UTC'
	});
	createdCompanies.push(companyId);
	return { owner, companyId };
}

async function inviteAndGetToken(companyId: string, ownerId: string, email: string) {
	await invite(companyId, ownerId, asAdmin(email));
	const message = sent.findLast((candidate) => candidate.to === email);
	const token = message?.text.match(/\/invite\/(\S+)/)?.[1];
	if (!token) throw new Error('No invitation email was sent');
	return token;
}

describe('team invitations', () => {
	let owner: { id: string; email: string };
	let companyId: string;

	beforeAll(async () => {
		({ owner, companyId } = await createOwnerCompany());
	});

	afterAll(async () => {
		for (const id of createdCompanies) {
			await withTenant(id, (tx) => tx.delete(company).where(eq(company.id, id)));
		}
		await db.delete(user).where(inArray(user.id, createdUsers));
	});

	it('stores only a hash of the invitation secret', async () => {
		const invitee = await createUser();
		const token = await inviteAndGetToken(companyId, owner.id, invitee.email);
		const secret = token.split('.')[1]!;

		const [row] = await withTenant(companyId, (tx) =>
			tx.select().from(invitation).where(eq(invitation.email, invitee.email))
		);

		expect(row?.tokenHash).toBeTruthy();
		expect(row?.tokenHash).not.toContain(secret);
	});

	it('adds a matching user as an admin, once', async () => {
		const invitee = await createUser();
		const token = await inviteAndGetToken(companyId, owner.id, invitee.email);

		expect(await findInvitation(token)).toMatchObject({
			email: invitee.email,
			companyName: 'Salon'
		});
		expect(await acceptInvitation(token, invitee)).toBe('accepted');
		expect(await getMembership(invitee.id)).toEqual({
			companyId,
			role: 'admin',
			staffId: null,
			locationIds: null
		});

		expect(await findInvitation(token)).toBeNull();
		const other = await createUser();
		expect(await acceptInvitation(token, { ...other, email: invitee.email })).toBe('invalid');
	});

	it('rejects a user whose email differs from the invitation', async () => {
		const invitee = await createUser();
		const stranger = await createUser();
		const token = await inviteAndGetToken(companyId, owner.id, invitee.email);

		expect(await acceptInvitation(token, stranger)).toBe('invalid');
		expect(await getMembership(stranger.id)).toBeNull();
	});

	it('rejects someone who already belongs to a company', async () => {
		const { owner: otherOwner } = await createOwnerCompany();
		const token = await inviteAndGetToken(companyId, owner.id, otherOwner.email);

		expect(await acceptInvitation(token, otherOwner)).toBe('already_member');
	});

	it('rejects malformed, forged and cross-company tokens', async () => {
		const invitee = await createUser();
		const token = await inviteAndGetToken(companyId, owner.id, invitee.email);
		const secret = token.split('.')[1]!;
		const { companyId: otherCompanyId } = await createOwnerCompany();

		for (const bad of [
			'',
			'not-a-token',
			`not-a-uuid.${secret}`,
			`${companyId}.wrong-secret`,
			`${otherCompanyId}.${secret}`,
			`${token}.extra`
		]) {
			expect(await findInvitation(bad)).toBeNull();
			expect(await acceptInvitation(bad, invitee)).toBe('invalid');
		}
	});

	it('rejects expired invitations', async () => {
		const invitee = await createUser();
		const token = await inviteAndGetToken(companyId, owner.id, invitee.email);
		await withTenant(companyId, (tx) =>
			tx
				.update(invitation)
				.set({ expiresAt: new Date(Date.now() - 1000) })
				.where(eq(invitation.email, invitee.email))
		);

		expect(await findInvitation(token)).toBeNull();
		expect(await acceptInvitation(token, invitee)).toBe('invalid');
	});

	it('invalidates the old link when re-inviting the same email', async () => {
		const invitee = await createUser();
		const first = await inviteAndGetToken(companyId, owner.id, invitee.email);
		const second = await inviteAndGetToken(companyId, owner.id, invitee.email);

		expect(await findInvitation(first)).toBeNull();
		expect(await findInvitation(second)).not.toBeNull();
	});

	it('invalidates the link when revoked', async () => {
		const invitee = await createUser();
		const token = await inviteAndGetToken(companyId, owner.id, invitee.email);
		const pending = await listPendingInvitations(companyId);
		const target = pending.find((row) => row.email === invitee.email);

		await revokeInvitation(companyId, target!.id);

		expect(await findInvitation(token)).toBeNull();
	});

	it('refuses to invite an existing team member', async () => {
		expect(await invite(companyId, owner.id, asAdmin(owner.email))).toEqual({
			status: 'already_member'
		});
	});
});

describe('invitation links', () => {
	it('returns the same link that was emailed, so it can be shared by hand', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const invitee = await createUser();

		const result = await invite(companyId, owner.id, asAdmin(invitee.email));
		const emailed = sent.findLast((message) => message.to === invitee.email);

		expect(result).toMatchObject({ status: 'created', emailed: true });
		expect(result.status === 'created' && emailed?.text.includes(result.link)).toBe(true);
	});

	it('still creates the invitation when email isn’t set up, and sends nothing', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const invitee = await createUser();
		emailSetUp.value = false;

		try {
			const result = await invite(companyId, owner.id, asAdmin(invitee.email));

			expect(result).toMatchObject({ status: 'created', emailed: false });
			expect(sent.some((message) => message.to === invitee.email)).toBe(false);
			if (result.status === 'created') {
				const token = result.link.split('/invite/')[1] as string;
				expect(await findInvitation(token)).toMatchObject({ email: invitee.email });
			}
		} finally {
			emailSetUp.value = true;
		}
	});
});

describe('removing team members', () => {
	it('removes an admin and ends their sessions, but never the owner', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const admin = await createUser();
		const token = await inviteAndGetToken(companyId, owner.id, admin.email);
		await acceptInvitation(token, admin);
		await db.insert(session).values({
			id: randomUUID(),
			token: randomUUID(),
			userId: admin.id,
			expiresAt: new Date(Date.now() + 60_000)
		});

		const members = await listMembers(companyId);
		await removeMember(companyId, members.find((row) => row.role === 'owner')!.id);
		expect(await getMembership(owner.id)).not.toBeNull();

		await removeMember(companyId, members.find((row) => row.role === 'admin')!.id);
		expect(await getMembership(admin.id)).toBeNull();
		expect(await db.select().from(session).where(eq(session.userId, admin.id))).toEqual([]);
	});
});

describe('resetting two-factor authentication', () => {
	async function turnOnTwoFactor(userId: string) {
		await db.update(user).set({ twoFactorEnabled: true }).where(eq(user.id, userId));
		await db
			.insert(twoFactor)
			.values({ id: randomUUID(), userId, secret: 'encrypted', backupCodes: 'encrypted' });
		await db.insert(session).values({
			id: randomUUID(),
			token: randomUUID(),
			userId,
			expiresAt: new Date(Date.now() + 60_000)
		});
	}

	it('turns it off for a team member, signs them out, records it and tells them', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const admin = await createUser();
		await acceptInvitation(await inviteAndGetToken(companyId, owner.id, admin.email), admin);
		await turnOnTwoFactor(admin.id);
		const member = (await listMembers(companyId)).find((row) => row.userId === admin.id)!;
		expect(member.twoFactorEnabled).toBe(true);

		const result = await resetTwoFactor(companyId, { id: owner.id, name: 'Olive' }, member.id);

		expect(result).toEqual({ name: 'Test' });
		const [row] = await db.select().from(user).where(eq(user.id, admin.id));
		expect(row?.twoFactorEnabled).toBe(false);
		expect(await db.select().from(twoFactor).where(eq(twoFactor.userId, admin.id))).toEqual([]);
		expect(await db.select().from(session).where(eq(session.userId, admin.id))).toEqual([]);

		const [event] = await listAuditEvents(companyId, { targetId: member.id });
		expect(event).toMatchObject({
			action: 'two_factor_reset',
			actorName: 'Olive',
			details: { memberName: 'Test' }
		});
		expect(sent.findLast((email) => email.to === admin.email)?.text).toContain('Olive reset');
	});

	it('refuses the owner, people without it, and other companies’ members', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const other = await createOwnerCompany();
		const actor = { id: owner.id, name: 'Olive' };
		const withIt = await createUser();
		const without = await createUser();
		for (const person of [withIt, without]) {
			await acceptInvitation(await inviteAndGetToken(companyId, owner.id, person.email), person);
		}
		await turnOnTwoFactor(owner.id);
		await turnOnTwoFactor(withIt.id);
		const members = await listMembers(companyId);
		const rowFor = (id: string) => members.find((row) => row.userId === id)!.id;

		expect(await resetTwoFactor(companyId, actor, rowFor(owner.id))).toBeNull();
		expect(await resetTwoFactor(companyId, actor, rowFor(without.id))).toBeNull();
		expect(await resetTwoFactor(other.companyId, actor, rowFor(withIt.id))).toBeNull();

		const rows = await db
			.select()
			.from(user)
			.where(inArray(user.id, [owner.id, withIt.id]));
		expect(rows.map((row) => row.twoFactorEnabled)).toEqual([true, true]);
		expect(await listAuditEvents(companyId)).toEqual([]);
		expect(await listAuditEvents(other.companyId)).toEqual([]);
	});
});

describe('stylist logins', () => {
	const profile = { title: '', email: '', phone: '' };

	async function inviteStylist(companyId: string, ownerId: string, staffId: string) {
		const invitee = await createUser();
		const result = await invite(companyId, ownerId, {
			email: invitee.email,
			role: 'stylist',
			staffId,
			locationIds: []
		});
		if (result.status !== 'created') throw new Error(result.status);
		return { invitee, token: result.link.split('/invite/')[1] as string };
	}

	it('links the stylist’s login to their staff record', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const sam = await createStaff(companyId, { name: 'Sam', ...profile });
		const { invitee, token } = await inviteStylist(companyId, owner.id, sam);

		expect(await findInvitation(token)).toMatchObject({ role: 'stylist', staffId: sam });
		expect(await acceptInvitation(token, invitee)).toBe('accepted');
		expect(await getMembership(invitee.id)).toEqual({
			companyId,
			role: 'stylist',
			staffId: sam,
			locationIds: null
		});
		expect(await listMembers(companyId)).toContainEqual(
			expect.objectContaining({ role: 'stylist', staffName: 'Sam' })
		);
	});

	it('gives each staff member one login, and none to inactive or other companies’ staff', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const sam = await createStaff(companyId, { name: 'Sam', ...profile });
		const { invitee, token } = await inviteStylist(companyId, owner.id, sam);
		await acceptInvitation(token, invitee);
		const gone = await createStaff(companyId, { name: 'Gone', ...profile });
		await setStaffActive(companyId, gone, false);
		const other = await createOwnerCompany();
		const theirs = await createStaff(other.companyId, { name: 'Theirs', ...profile });

		for (const staffId of [sam, gone, theirs]) {
			const someone = await createUser();
			expect(
				await invite(companyId, owner.id, {
					email: someone.email,
					role: 'stylist',
					staffId,
					locationIds: []
				})
			).toEqual({ status: 'staff_unavailable' });
		}
	});

	it('removes the login and signs them out when the staff member is deactivated', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const sam = await createStaff(companyId, { name: 'Sam', ...profile });
		const { invitee, token } = await inviteStylist(companyId, owner.id, sam);
		await acceptInvitation(token, invitee);
		await db.insert(session).values({
			id: randomUUID(),
			token: randomUUID(),
			userId: invitee.id,
			expiresAt: new Date(Date.now() + 60_000)
		});

		expect(await setStaffActive(companyId, sam, false)).toBe('ok');

		expect(await getMembership(invitee.id)).toBeNull();
		expect(await db.select().from(session).where(eq(session.userId, invitee.id))).toEqual([]);
	});

	it('lets the owner remove a stylist like an admin', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const sam = await createStaff(companyId, { name: 'Sam', ...profile });
		const { invitee, token } = await inviteStylist(companyId, owner.id, sam);
		await acceptInvitation(token, invitee);

		const members = await listMembers(companyId);
		await removeMember(companyId, members.find((row) => row.role === 'stylist')!.id);

		expect(await getMembership(invitee.id)).toBeNull();
	});
});

describe('manager logins', () => {
	async function withSecondLocation() {
		const { owner, companyId } = await createOwnerCompany();
		await createLocation(companyId, {
			name: 'Uptown',
			address: '',
			phone: '',
			timeZone: 'UTC',
			openingHours: defaultOpeningHours()
		});
		const locations = await listLocations(companyId);
		const id = (name: string) => locations.find((row) => row.name === name)!.id;
		return { owner, companyId, main: id('Main'), uptown: id('Uptown') };
	}

	async function inviteManager(companyId: string, ownerId: string, locationIds: string[]) {
		const invitee = await createUser();
		const result = await invite(companyId, ownerId, {
			email: invitee.email,
			role: 'manager',
			staffId: null,
			locationIds
		});
		return { invitee, result };
	}

	it('gives a manager the locations they were invited to run', async () => {
		const { owner, companyId, uptown } = await withSecondLocation();
		const { invitee, result } = await inviteManager(companyId, owner.id, [uptown]);
		if (result.status !== 'created') throw new Error(result.status);
		const token = result.link.split('/invite/')[1] as string;

		expect(await findInvitation(token)).toMatchObject({
			role: 'manager',
			locationNames: ['Uptown']
		});
		expect(await acceptInvitation(token, invitee)).toBe('accepted');
		expect(await getMembership(invitee.id)).toEqual({
			companyId,
			role: 'manager',
			staffId: null,
			locationIds: [uptown]
		});
		expect(await listMembers(companyId)).toContainEqual(
			expect.objectContaining({ role: 'manager', locationNames: ['Uptown'] })
		);
	});

	it('refuses another company’s location', async () => {
		const { owner, companyId } = await withSecondLocation();
		const other = await withSecondLocation();

		const { result } = await inviteManager(companyId, owner.id, [other.main]);
		expect(result).toEqual({ status: 'location_unavailable' });
	});

	it('changes a manager’s locations, and nobody else’s', async () => {
		const { owner, companyId, main, uptown } = await withSecondLocation();
		const { invitee, result } = await inviteManager(companyId, owner.id, [main]);
		if (result.status !== 'created') throw new Error(result.status);
		await acceptInvitation(result.link.split('/invite/')[1] as string, invitee);
		const members = await listMembers(companyId);
		const manager = members.find((row) => row.role === 'manager')!;
		const ownerRow = members.find((row) => row.role === 'owner')!;
		const other = await withSecondLocation();

		expect(await setManagerLocations(companyId, manager.id, [uptown])).toBe(true);
		expect((await getMembership(invitee.id))?.locationIds).toEqual([uptown]);
		expect(await setManagerLocations(companyId, ownerRow.id, [uptown])).toBe(false);
		expect(await setManagerLocations(companyId, manager.id, [other.main])).toBe(false);
		expect((await getMembership(invitee.id))?.locationIds).toEqual([uptown]);
	});
});
