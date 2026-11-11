import { asc, eq } from 'drizzle-orm';
import { service } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';

export type ServiceInput = {
	name: string;
	category: string;
	priceMinor: number;
	durationMinutes: number;
	/** Minutes the stylist stays blocked afterwards. Leave out for none. */
	bufferMinutes?: number;
};

export async function listServices(companyId: string) {
	return withTenant(companyId, (tx) =>
		tx.select().from(service).orderBy(asc(service.category), asc(service.name), asc(service.id))
	);
}

export async function getService(companyId: string, serviceId: string) {
	return withTenant(companyId, async (tx) => {
		const [row] = await tx.select().from(service).where(eq(service.id, serviceId));
		return row ?? null;
	});
}

export async function createService(companyId: string, input: ServiceInput) {
	await withTenant(companyId, (tx) => tx.insert(service).values({ companyId, ...input }));
}

export async function updateService(
	companyId: string,
	serviceId: string,
	input: ServiceInput
): Promise<boolean> {
	const rows = await withTenant(companyId, (tx) =>
		tx.update(service).set(input).where(eq(service.id, serviceId)).returning({ id: service.id })
	);
	return rows.length > 0;
}

export async function setServiceActive(
	companyId: string,
	serviceId: string,
	isActive: boolean
): Promise<boolean> {
	const rows = await withTenant(companyId, (tx) =>
		tx
			.update(service)
			.set({ isActive })
			.where(eq(service.id, serviceId))
			.returning({ id: service.id })
	);
	return rows.length > 0;
}
