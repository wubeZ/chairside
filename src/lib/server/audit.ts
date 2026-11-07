import { and, desc, eq } from 'drizzle-orm';
import { auditEvent, type AuditDetails } from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';

export type Actor = { id: string; name: string };
type AuditAction = (typeof auditEvent.$inferInsert)['action'];

/** Call inside the transaction making the change, so the record and the change can't diverge. */
export async function recordEvent(
	tx: Tx,
	companyId: string,
	actor: Actor | null,
	action: AuditAction,
	targetId: string,
	details: AuditDetails = {}
) {
	await tx.insert(auditEvent).values({
		companyId,
		actorUserId: actor?.id ?? null,
		actorName: actor?.name ?? 'System',
		action,
		targetId,
		details
	});
}

export async function listAuditEvents(
	companyId: string,
	options: { targetId?: string; limit?: number } = {}
) {
	return withTenant(companyId, (tx) =>
		tx
			.select()
			.from(auditEvent)
			.where(and(options.targetId ? eq(auditEvent.targetId, options.targetId) : undefined))
			.orderBy(desc(auditEvent.createdAt))
			.limit(options.limit ?? 200)
	);
}
