import { createHash, randomBytes } from 'node:crypto';
import { and, asc, eq, gt, isNull, ne } from 'drizzle-orm';
import { ORIGIN } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { company, invitation, membership, session, staff, user } from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';
import { canSendEmail, sendEmail } from '#lib/server/email.ts';
import { getMembership } from '#lib/server/company.ts';
import { uuidSchema, type InviteInput } from '#lib/server/validation.ts';
import { m } from '#lib/paraglide/messages.js';

const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

const hashSecret = (secret: string) => createHash('sha256').update(secret).digest('hex');

/**
 * Invite tokens are `<companyId>.<secret>`. The company ID sets the tenant context needed to
 * look the invitation up under row-level security; only a hash of the secret is stored.
 */
function parseToken(token: string) {
	const [companyId, secret, extra] = token.split('.');
	if (!secret || extra !== undefined || !uuidSchema.safeParse(companyId).success) return null;
	return { companyId: companyId as string, tokenHash: hashSecret(secret) };
}

export async function listMembers(companyId: string) {
	return withTenant(companyId, (tx) =>
		tx
			.select({
				id: membership.id,
				userId: membership.userId,
				role: membership.role,
				name: user.name,
				email: user.email,
				staffName: staff.name
			})
			.from(membership)
			.innerJoin(user, eq(user.id, membership.userId))
			.leftJoin(staff, eq(staff.id, membership.staffId))
			.orderBy(asc(membership.createdAt))
	);
}

export async function listPendingInvitations(companyId: string) {
	return withTenant(companyId, (tx) =>
		tx
			.select({
				id: invitation.id,
				email: invitation.email,
				role: invitation.role,
				staffName: staff.name,
				expiresAt: invitation.expiresAt
			})
			.from(invitation)
			.leftJoin(staff, eq(staff.id, invitation.staffId))
			.where(and(isNull(invitation.acceptedAt), gt(invitation.expiresAt, new Date())))
			.orderBy(asc(invitation.createdAt))
	);
}

/** Active staff members who could be given a stylist login: those without one yet. */
export async function listStaffWithoutLogin(companyId: string) {
	return withTenant(companyId, (tx) =>
		tx
			.select({ id: staff.id, name: staff.name, email: staff.email })
			.from(staff)
			.leftJoin(membership, eq(membership.staffId, staff.id))
			.where(and(eq(staff.isActive, true), isNull(membership.id)))
			.orderBy(asc(staff.name), asc(staff.id))
	);
}

export type InviteResult =
	| { status: 'created'; link: string; emailed: boolean }
	| { status: 'already_member' | 'staff_unavailable' };

/**
 * Creates an invitation, replacing any pending one for the same email. A stylist's invitation
 * names their staff record, which must be active and without a login. Returns the link, which
 * the owner can share by hand, and emails it too when email is set up. A failed email doesn't
 * undo the invitation, because the link still works.
 */
export async function invite(
	companyId: string,
	invitedByUserId: string,
	input: InviteInput
): Promise<InviteResult> {
	const { email, role, staffId } = input;
	const secret = randomBytes(32).toString('base64url');

	const outcome = await withTenant(companyId, async (tx) => {
		const existing = await tx
			.select({ id: membership.id })
			.from(membership)
			.innerJoin(user, eq(user.id, membership.userId))
			.where(eq(user.email, email));
		if (existing.length > 0) return { status: 'already_member' as const };

		if (staffId) {
			const [person] = await tx
				.select({ isActive: staff.isActive, login: membership.id })
				.from(staff)
				.leftJoin(membership, eq(membership.staffId, staff.id))
				.where(eq(staff.id, staffId));
			if (!person?.isActive || person.login) return { status: 'staff_unavailable' as const };
		}

		await tx
			.delete(invitation)
			.where(and(eq(invitation.email, email), isNull(invitation.acceptedAt)));
		await tx.insert(invitation).values({
			companyId,
			email,
			role,
			staffId,
			invitedByUserId,
			tokenHash: hashSecret(secret),
			expiresAt: new Date(Date.now() + INVITE_LIFETIME_MS)
		});

		const [row] = await tx.select({ name: company.name }).from(company);
		return { status: 'created' as const, companyName: row?.name ?? '' };
	});

	if (outcome.status !== 'created') return outcome;
	const { companyName } = outcome;

	const link = `${ORIGIN}/invite/${companyId}.${secret}`;
	let emailed = false;
	if (canSendEmail()) {
		try {
			await sendEmail({
				to: email,
				subject: m.email_invite_subject({ company: companyName }),
				text: m.email_invite_body({ company: companyName, url: link })
			});
			emailed = true;
		} catch {
			console.error('Failed to send invitation email');
		}
	}

	return { status: 'created', link, emailed };
}

export async function revokeInvitation(companyId: string, invitationId: string) {
	await withTenant(companyId, (tx) =>
		tx.delete(invitation).where(and(eq(invitation.id, invitationId), isNull(invitation.acceptedAt)))
	);
}

/** Removes an admin or stylist and ends their sessions. The owner cannot be removed. */
export async function removeMember(companyId: string, membershipId: string) {
	await withTenant(companyId, async (tx) => {
		const [removed] = await tx
			.delete(membership)
			.where(and(eq(membership.id, membershipId), ne(membership.role, 'owner')))
			.returning({ userId: membership.userId });

		if (removed) await tx.delete(session).where(eq(session.userId, removed.userId));
	});
}

function findUsable(tx: Tx, tokenHash: string) {
	return tx
		.select({
			id: invitation.id,
			email: invitation.email,
			role: invitation.role,
			staffId: invitation.staffId,
			companyName: company.name
		})
		.from(invitation)
		.innerJoin(company, eq(company.id, invitation.companyId))
		.where(
			and(
				eq(invitation.tokenHash, tokenHash),
				isNull(invitation.acceptedAt),
				gt(invitation.expiresAt, new Date())
			)
		);
}

export async function findInvitation(token: string) {
	const parsed = parseToken(token);
	if (!parsed) return null;

	const [row] = await withTenant(parsed.companyId, (tx) => findUsable(tx, parsed.tokenHash));
	return row ?? null;
}

export async function emailHasAccount(email: string): Promise<boolean> {
	const rows = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
	return rows.length > 0;
}

export type AcceptResult = 'accepted' | 'invalid' | 'already_member';

/** The signed-in user's email must match the invitation, which proves they received it. */
export async function acceptInvitation(
	token: string,
	currentUser: { id: string; email: string }
): Promise<AcceptResult> {
	const parsed = parseToken(token);
	if (!parsed) return 'invalid';

	if (await getMembership(currentUser.id)) return 'already_member';

	return withTenant(parsed.companyId, async (tx) => {
		const [found] = await findUsable(tx, parsed.tokenHash);
		if (!found || found.email !== currentUser.email.toLowerCase()) return 'invalid';

		await tx.update(invitation).set({ acceptedAt: new Date() }).where(eq(invitation.id, found.id));
		await tx.insert(membership).values({
			companyId: parsed.companyId,
			userId: currentUser.id,
			role: found.role,
			staffId: found.staffId
		});
		return 'accepted';
	});
}
