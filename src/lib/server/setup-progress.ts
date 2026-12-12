import { isNull } from 'drizzle-orm';
import {
	appointment,
	client,
	company,
	service,
	staffLocationHours
} from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';

export type SetupStep = 'services' | 'team' | 'online' | 'clients' | 'booking';

/**
 * Which first-run steps a company has done, in the order the checklist shows them. Only owners
 * can change online booking, so the step for it is left out for everyone else.
 */
export async function getSetupProgress(companyId: string, options: { online: boolean }) {
	return withTenant(companyId, async (tx) => {
		const exists = async (rows: Promise<unknown[]>) => (await rows).length > 0;

		const services = await exists(tx.select({ id: service.id }).from(service).limit(1));
		// A stylist only counts once they work somewhere, because only then can they be booked.
		const team = await exists(
			tx.select({ id: staffLocationHours.staffId }).from(staffLocationHours).limit(1)
		);
		const clients = await exists(
			tx.select({ id: client.id }).from(client).where(isNull(client.deletedAt)).limit(1)
		);
		const booking = await exists(tx.select({ id: appointment.id }).from(appointment).limit(1));
		const [settings] = await tx.select({ online: company.bookingEnabled }).from(company);

		const steps: { step: SetupStep; done: boolean }[] = [
			{ step: 'services', done: services },
			{ step: 'team', done: team },
			...(options.online ? [{ step: 'online' as const, done: settings?.online ?? false }] : []),
			{ step: 'clients', done: clients },
			{ step: 'booking', done: booking }
		];
		return { steps, complete: steps.every((entry) => entry.done) };
	});
}
