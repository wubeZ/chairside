import { and, asc, eq, gt, ne } from 'drizzle-orm';
import {
	appointment,
	company,
	location,
	membership,
	membershipLocation,
	service
} from '#lib/server/db/schema.ts';
import { withTenant, withUser } from '#lib/server/db/tenant.ts';
import { defaultOpeningHours, type OpeningHours } from '#lib/opening-hours.ts';
import { defaultWeekStart } from '#lib/week-start.ts';

export const ACTIVE_LOCATION_COOKIE = 'active_location';

export type CompanyInput = { name: string; currency: string; locale: string; weekStart: number };
export type LocationInput = {
	name: string;
	address: string;
	phone: string;
	timeZone: string;
	openingHours: OpeningHours;
	latitude?: number | null;
	longitude?: number | null;
};

/**
 * The user's company and role. `locationIds` lists a manager's locations, and is null for
 * everyone else: owners and admins have all of them, and a stylist's follow their staff record.
 */
export async function getMembership(userId: string) {
	return withUser(userId, async (tx) => {
		const [row] = await tx
			.select({
				id: membership.id,
				companyId: membership.companyId,
				role: membership.role,
				staffId: membership.staffId
			})
			.from(membership)
			.where(eq(membership.userId, userId));
		if (!row) return null;

		const { id, ...found } = row;
		if (found.role !== 'manager') return { ...found, locationIds: null };
		const runs = await tx
			.select({ locationId: membershipLocation.locationId })
			.from(membershipLocation)
			.where(eq(membershipLocation.membershipId, id));
		return { ...found, locationIds: runs.map((place) => place.locationId) };
	});
}

/** Creates a company, its first location and the owner's membership, all or nothing. */
export async function createCompany(
	userId: string,
	input: Omit<CompanyInput, 'weekStart'> & {
		weekStart?: number;
		locationName: string;
		timeZone: string;
	}
) {
	const companyId = crypto.randomUUID();

	await withTenant(companyId, async (tx) => {
		await tx.insert(company).values({
			id: companyId,
			name: input.name,
			currency: input.currency,
			locale: input.locale,
			weekStart: input.weekStart ?? defaultWeekStart(input.locale)
		});
		await tx.insert(location).values({
			companyId,
			name: input.locationName,
			timeZone: input.timeZone,
			openingHours: defaultOpeningHours()
		});
		await tx.insert(membership).values({ companyId, userId, role: 'owner' });
	});

	return companyId;
}

export async function getCompany(companyId: string) {
	return withTenant(companyId, async (tx) => {
		const [row] = await tx.select().from(company).where(eq(company.id, companyId));
		if (!row) throw new Error('Company not found for an existing membership');
		return row;
	});
}

/** Existing prices are in minor units of the current currency, so it can't change under them. */
export async function isCurrencyLocked(companyId: string): Promise<boolean> {
	return withTenant(companyId, async (tx) => {
		const rows = await tx.select({ id: service.id }).from(service).limit(1);
		return rows.length > 0;
	});
}

/** Returns false if this would change a locked currency. */
export async function updateCompany(companyId: string, input: CompanyInput): Promise<boolean> {
	return withTenant(companyId, async (tx) => {
		// Lock the row so a service can't be created between the check and the update.
		const [current] = await tx.select().from(company).for('update');
		if (current && current.currency !== input.currency) {
			const services = await tx.select({ id: service.id }).from(service).limit(1);
			if (services.length > 0) return false;
		}

		await tx.update(company).set(input).where(eq(company.id, companyId));
		return true;
	});
}

export async function listLocations(companyId: string) {
	return withTenant(companyId, (tx) =>
		tx.select().from(location).orderBy(asc(location.name), asc(location.id))
	);
}

export async function getLocation(companyId: string, locationId: string) {
	return withTenant(companyId, async (tx) => {
		const [row] = await tx.select().from(location).where(eq(location.id, locationId));
		return row ?? null;
	});
}

export async function createLocation(companyId: string, input: LocationInput) {
	await withTenant(companyId, (tx) => tx.insert(location).values({ companyId, ...input }));
}

export async function updateLocation(
	companyId: string,
	locationId: string,
	input: LocationInput
): Promise<boolean> {
	const rows = await withTenant(companyId, (tx) =>
		tx.update(location).set(input).where(eq(location.id, locationId)).returning({ id: location.id })
	);
	return rows.length > 0;
}

export type DeactivateResult = 'ok' | 'last_active' | 'has_bookings';

/**
 * Refuses to leave the company with no active location, or to hide a location with upcoming
 * appointments, whose calendar would become unreachable.
 */
export async function setLocationActive(
	companyId: string,
	locationId: string,
	isActive: boolean,
	now: Date = new Date()
): Promise<DeactivateResult> {
	return withTenant(companyId, async (tx) => {
		if (!isActive) {
			// Lock the company row so two simultaneous deactivations can't both pass this check.
			await tx.select({ id: company.id }).from(company).for('update');
			const others = await tx
				.select({ id: location.id })
				.from(location)
				.where(and(eq(location.isActive, true), ne(location.id, locationId)))
				.limit(1);
			if (others.length === 0) return 'last_active';

			const upcoming = await tx
				.select({ id: appointment.id })
				.from(appointment)
				.where(
					and(
						eq(appointment.locationId, locationId),
						eq(appointment.status, 'booked'),
						gt(appointment.startsAt, now)
					)
				)
				.limit(1);
			if (upcoming.length > 0) return 'has_bookings';
		}

		await tx.update(location).set({ isActive }).where(eq(location.id, locationId));
		return 'ok';
	});
}
