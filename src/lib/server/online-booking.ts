import { and, asc, eq, inArray, not, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { company, service, staff } from '#lib/server/db/schema.ts';
import { withTenant } from '#lib/server/db/tenant.ts';

export type BookingSettingsInput = {
	enabled: boolean;
	slug: string | null;
	minNoticeMinutes: number;
	maxDaysAhead: number;
	cancelCutoffHours: number;
	/** The services and stylists clients can choose online. Everything else is hidden there. */
	serviceIds: string[];
	staffIds: string[];
};

export async function getBookingSettings(companyId: string) {
	return withTenant(companyId, async (tx) => {
		const [settings] = await tx
			.select({
				name: company.name,
				enabled: company.bookingEnabled,
				slug: company.bookingSlug,
				minNoticeMinutes: company.bookingMinNoticeMinutes,
				maxDaysAhead: company.bookingMaxDaysAhead,
				cancelCutoffHours: company.bookingCancelCutoffHours
			})
			.from(company);
		const services = await tx
			.select({
				id: service.id,
				name: service.name,
				category: service.category,
				bookableOnline: service.bookableOnline
			})
			.from(service)
			.where(eq(service.isActive, true))
			.orderBy(asc(service.category), asc(service.name), asc(service.id));
		const stylists = await tx
			.select({ id: staff.id, name: staff.name, bookableOnline: staff.bookableOnline })
			.from(staff)
			.where(eq(staff.isActive, true))
			.orderBy(asc(staff.name), asc(staff.id));
		if (!settings) throw new Error('Company not found for an existing membership');
		return { ...settings, services, stylists };
	});
}

/** Postgres error 23505 on the booking address: another company already has it. */
function isSlugTaken(error: unknown): boolean {
	const cause = (error as { cause?: { code?: unknown; constraint_name?: unknown } })?.cause;
	return cause?.code === '23505' && cause.constraint_name === 'company_booking_slug_key';
}

export async function updateBookingSettings(
	companyId: string,
	input: BookingSettingsInput
): Promise<'saved' | 'slug_taken'> {
	try {
		await withTenant(companyId, async (tx) => {
			await tx
				.update(company)
				.set({
					bookingEnabled: input.enabled,
					bookingSlug: input.slug,
					bookingMinNoticeMinutes: input.minNoticeMinutes,
					bookingMaxDaysAhead: input.maxDaysAhead,
					bookingCancelCutoffHours: input.cancelCutoffHours
				})
				.where(eq(company.id, companyId));

			// Only active services and stylists are listed, so only they change.
			const chosen = (ids: string[], column: typeof service.id | typeof staff.id) =>
				ids.length > 0 ? inArray(column, ids) : sql`false`;
			for (const [table, ids] of [
				[service, input.serviceIds],
				[staff, input.staffIds]
			] as const) {
				await tx
					.update(table)
					.set({ bookableOnline: true })
					.where(and(eq(table.isActive, true), chosen(ids, table.id)));
				await tx
					.update(table)
					.set({ bookableOnline: false })
					.where(and(eq(table.isActive, true), not(chosen(ids, table.id))));
			}
		});
		return 'saved';
	} catch (error) {
		if (isSlugTaken(error)) return 'slug_taken';
		throw error;
	}
}

/**
 * The company taking online bookings at this address, or null. Public pages can't choose a
 * company first, so this goes through a database function that reveals only the ID.
 */
export async function findBookingCompany(slug: string): Promise<string | null> {
	const rows = await db.execute<{ id: string | null }>(
		sql`select public_booking_company(${slug}) as id`
	);
	return rows[0]?.id ?? null;
}
