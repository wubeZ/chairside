import { createHash, randomBytes } from 'node:crypto';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import { ORIGIN } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { company, invitation, membership, session, user } from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';
import { canSendEmail, sendEmail } from '#lib/server/email.ts';
import { getMembership } from '#lib/server/company.ts';
import { uuidSchema } from '#lib/server/validation.ts';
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
				email: user.email
			})
			.from(membership)
			.innerJoin(user, eq(user.id, membership.userId))
			.orderBy(asc(membership.createdAt))
	);
}

export async function listPendingInvitations(companyId: string) {
	return withTenant(companyId, (tx) =>
		tx
			.select({ id: invitation.id, email: invitation.email, expiresAt: invitation.expiresAt })
			.from(invitation)
			.where(and(isNull(invitation.acceptedAt), gt(invitation.expiresAt, new Date())))
			.orderBy(asc(invitation.createdAt))
	);
}

export type InviteResult =
	{ status: 'created'; link: string; emailed: boolean } | { status: 'already_member' };

/**
 * Creates an invitation, replacing any pending one for the same email. Returns its link, which
 * the owner can share by hand, and emails it too when email is set up. A failed email doesn't
 * undo the invitation, because the link still works.
 */
export async function inviteAdmin(
	companyId: string,
	invitedByUserId: string,
	email: string
): Promise<InviteResult> {
	const secret = randomBytes(32).toString('base64url');

	const companyName = await withTenant(companyId, async (tx) => {
		const existing = await tx
			.select({ id: membership.id })
			.from(membership)
			.innerJoin(user, eq(user.id, membership.userId))
			.where(eq(user.email, email));
		if (existing.length > 0) return null;

		await tx
			.delete(invitation)
			.where(and(eq(invitation.email, email), isNull(invitation.acceptedAt)));
		await tx.insert(invitation).values({
			companyId,
			email,
			invitedByUserId,
			tokenHash: hashSecret(secret),
			expiresAt: new Date(Date.now() + INVITE_LIFETIME_MS)
		});

		const [row] = await tx.select({ name: company.name }).from(company);
		return row?.name ?? '';
	});

	if (companyName === null) return { status: 'already_member' };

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

/** Removes an admin and ends their sessions. The owner cannot be removed. */
export async function removeMember(companyId: string, membershipId: string) {
	await withTenant(companyId, async (tx) => {
		const [removed] = await tx
			.delete(membership)
			.where(and(eq(membership.id, membershipId), eq(membership.role, 'admin')))
			.returning({ userId: membership.userId });

		if (removed) await tx.delete(session).where(eq(session.userId, removed.userId));
	});
}

function findUsable(tx: Tx, tokenHash: string) {
	return tx
		.select({ id: invitation.id, email: invitation.email, companyName: company.name })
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
			role: 'admin'
		});
		return 'accepted';
	});
}
