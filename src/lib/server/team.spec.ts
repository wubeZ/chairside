import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createCompany, getMembership } from '#lib/server/company.ts';
import { db } from '#lib/server/db/index.ts';
import { company, invitation, session, user } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import {
	acceptInvitation,
	findInvitation,
	inviteAdmin,
	listPendingInvitations,
	removeMember,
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
	await inviteAdmin(companyId, ownerId, email);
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
		expect(await getMembership(invitee.id)).toEqual({ companyId, role: 'admin' });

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
		expect(await inviteAdmin(companyId, owner.id, owner.email)).toEqual({
			status: 'already_member'
		});
	});
});

describe('invitation links', () => {
	it('returns the same link that was emailed, so it can be shared by hand', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const invitee = await createUser();

		const result = await inviteAdmin(companyId, owner.id, invitee.email);
		const emailed = sent.findLast((message) => message.to === invitee.email);

		expect(result).toMatchObject({ status: 'created', emailed: true });
		expect(result.status === 'created' && emailed?.text.includes(result.link)).toBe(true);
	});

	it('still creates the invitation when email isn’t set up, and sends nothing', async () => {
		const { owner, companyId } = await createOwnerCompany();
		const invitee = await createUser();
		emailSetUp.value = false;

		try {
			const result = await inviteAdmin(companyId, owner.id, invitee.email);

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
