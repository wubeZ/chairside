import { eq } from 'drizzle-orm';
import { ORIGIN } from '$app/env/private';
import { recordEvent, type Actor } from '#lib/server/audit.ts';
import { membership } from '#lib/server/db/schema.ts';
import { withTenant, withUser } from '#lib/server/db/tenant.ts';
import { canSendEmail, sendEmail } from '#lib/server/email.ts';
import { m } from '#lib/paraglide/messages.js';

export type TwoFactorChange = 'two_factor_disabled' | 'backup_codes_generated';

/** Better Auth endpoints, after /api/auth, whose success is a change worth recording. */
export const TWO_FACTOR_CHANGES: Record<string, TwoFactorChange> = {
	'/two-factor/disable': 'two_factor_disabled',
	'/two-factor/generate-backup-codes': 'backup_codes_generated'
};

/**
 * Records a change a user made to their own two-factor authentication in their company's
 * activity log, and emails them about it, so someone who got hold of their session and password
 * can't weaken it unnoticed. Better Auth has already saved the change, so the record is written
 * straight after it rather than in the same transaction.
 */
export async function noteTwoFactorChange(
	user: Actor & { email: string },
	change: TwoFactorChange
) {
	const [member] = await withUser(user.id, (tx) =>
		tx
			.select({ id: membership.id, companyId: membership.companyId })
			.from(membership)
			.where(eq(membership.userId, user.id))
	);
	if (member) {
		await withTenant(member.companyId, (tx) =>
			recordEvent(tx, member.companyId, user, change, member.id, { memberName: user.name })
		);
	}

	if (!canSendEmail()) return;
	const url = `${ORIGIN}/account`;
	await sendEmail(
		change === 'two_factor_disabled'
			? {
					to: user.email,
					subject: m.email_two_factor_off_subject(),
					text: m.email_two_factor_off_body({ url })
				}
			: {
					to: user.email,
					subject: m.email_backup_codes_subject(),
					text: m.email_backup_codes_body({ url })
				}
	);
}
