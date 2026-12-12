import { and, asc, count, desc, eq, gt, inArray } from 'drizzle-orm';
import { STYLIST_COLORS } from '#lib/stylist-colors.ts';
import {
	appointment,
	invitation,
	location,
	membership,
	service,
	session,
	staff,
	staffLocationHours,
	staffService,
	staffTimeOff
} from '#lib/server/db/schema.ts';
import { withTenant, type Tx } from '#lib/server/db/tenant.ts';
import type { OpeningHours } from '#lib/opening-hours.ts';

export type StaffInput = { name: string; title: string; email: string; phone: string };
/** Whole days, or part of one day when both times are set. */
export type TimeOffInput = {
	startDate: string;
	endDate: string;
	startTime: string | null;
	endTime: string | null;
	note: string;
};

export async function listStaff(companyId: string) {
	return withTenant(companyId, async (tx) => {
		const [people, assignments, skills] = await Promise.all([
			tx.select().from(staff).orderBy(asc(staff.name), asc(staff.id)),
			tx
				.select({
					staffId: staffLocationHours.staffId,
					locationId: location.id,
					name: location.name
				})
				.from(staffLocationHours)
				.innerJoin(location, eq(location.id, staffLocationHours.locationId))
				.orderBy(asc(location.name)),
			tx.select({ staffId: staffService.staffId }).from(staffService)
		]);

		return people.map((person) => ({
			...person,
			locationIds: assignments
				.filter((row) => row.staffId === person.id)
				.map((row) => row.locationId),
			locationNames: assignments.filter((row) => row.staffId === person.id).map((row) => row.name),
			serviceCount: skills.filter((row) => row.staffId === person.id).length
		}));
	});
}

export async function getStaffDetail(companyId: string, staffId: string) {
	return withTenant(companyId, async (tx) => {
		const [person] = await tx.select().from(staff).where(eq(staff.id, staffId));
		if (!person) return null;

		const [skills, hours, timeOff] = await Promise.all([
			tx
				.select({ serviceId: staffService.serviceId })
				.from(staffService)
				.where(eq(staffService.staffId, staffId)),
			tx.select().from(staffLocationHours).where(eq(staffLocationHours.staffId, staffId)),
			tx
				.select()
				.from(staffTimeOff)
				.where(eq(staffTimeOff.staffId, staffId))
				.orderBy(desc(staffTimeOff.startDate))
		]);

		return { person, serviceIds: skills.map((row) => row.serviceId), hours, timeOff };
	});
}

/** Returns the new staff member's ID. */
export async function createStaff(companyId: string, input: StaffInput): Promise<string> {
	return withTenant(companyId, (tx) => insertStaff(tx, companyId, input));
}

async function insertStaff(tx: Tx, companyId: string, input: StaffInput): Promise<string> {
	// Hand out the eight colours in order, so a salon's first eight stylists all differ.
	const [existing] = await tx.select({ total: count() }).from(staff);
	const [row] = await tx
		.insert(staff)
		.values({ companyId, ...input, colorIndex: (existing?.total ?? 0) % STYLIST_COLORS })
		.returning({ id: staff.id });
	return (row as { id: string }).id;
}

/**
 * Adds a staff member with the locations they work at, on each location's opening hours, and the
 * services they do, so they can be booked straight away. Returns null, and adds nothing, if a
 * location isn't this company's and active, or a service isn't this company's.
 */
export async function addStaffMember(
	companyId: string,
	input: StaffInput,
	setup: { locationIds: string[]; serviceIds: string[] }
): Promise<string | null> {
	const locationIds = [...new Set(setup.locationIds)];
	const serviceIds = [...new Set(setup.serviceIds)];

	return withTenant(companyId, async (tx) => {
		const places =
			locationIds.length > 0
				? await tx
						.select({ id: location.id, hours: location.openingHours })
						.from(location)
						.where(and(inArray(location.id, locationIds), eq(location.isActive, true)))
				: [];
		const services =
			serviceIds.length > 0
				? await tx.select({ id: service.id }).from(service).where(inArray(service.id, serviceIds))
				: [];
		if (places.length !== locationIds.length || services.length !== serviceIds.length) {
			return null;
		}

		const staffId = await insertStaff(tx, companyId, input);
		if (places.length > 0) {
			await tx
				.insert(staffLocationHours)
				.values(
					places.map((place) => ({ companyId, staffId, locationId: place.id, hours: place.hours }))
				);
		}
		if (services.length > 0) {
			await tx
				.insert(staffService)
				.values(services.map((row) => ({ companyId, staffId, serviceId: row.id })));
		}
		return staffId;
	});
}

export async function updateStaff(
	companyId: string,
	staffId: string,
	input: StaffInput
): Promise<boolean> {
	const rows = await withTenant(companyId, (tx) =>
		tx.update(staff).set(input).where(eq(staff.id, staffId)).returning({ id: staff.id })
	);
	return rows.length > 0;
}

/**
 * Refuses to deactivate someone with upcoming appointments, which would need a new stylist.
 * Deactivating also removes their stylist login.
 */
export async function setStaffActive(
	companyId: string,
	staffId: string,
	isActive: boolean,
	now: Date = new Date()
): Promise<'ok' | 'not_found' | 'has_bookings'> {
	return withTenant(companyId, async (tx) => {
		if (!isActive) {
			const upcoming = await tx
				.select({ id: appointment.id })
				.from(appointment)
				.where(
					and(
						eq(appointment.staffId, staffId),
						eq(appointment.status, 'booked'),
						gt(appointment.startsAt, now)
					)
				)
				.limit(1);
			if (upcoming.length > 0) return 'has_bookings';
		}

		const rows = await tx
			.update(staff)
			.set({ isActive })
			.where(eq(staff.id, staffId))
			.returning({ id: staff.id });
		if (rows.length === 0) return 'not_found';

		// Someone who no longer works here loses their login and any invitation, and is signed
		// out. Reactivating them doesn't restore it: the owner invites them again.
		if (!isActive) {
			await tx.delete(invitation).where(eq(invitation.staffId, staffId));
			const removed = await tx
				.delete(membership)
				.where(eq(membership.staffId, staffId))
				.returning({ userId: membership.userId });
			for (const { userId } of removed) {
				await tx.delete(session).where(eq(session.userId, userId));
			}
		}
		return 'ok';
	});
}

/** Replaces the services someone performs. Returns false if any ID isn't this company's. */
export async function setStaffServices(
	companyId: string,
	staffId: string,
	serviceIds: string[]
): Promise<boolean> {
	const unique = [...new Set(serviceIds)];

	return withTenant(companyId, async (tx) => {
		const [person] = await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, staffId));
		if (!person) return false;

		if (unique.length > 0) {
			const found = await tx
				.select({ id: service.id })
				.from(service)
				.where(inArray(service.id, unique));
			if (found.length !== unique.length) return false;
		}

		await tx.delete(staffService).where(eq(staffService.staffId, staffId));
		if (unique.length > 0) {
			await tx
				.insert(staffService)
				.values(unique.map((serviceId) => ({ companyId, staffId, serviceId })));
		}
		return true;
	});
}

/** Assigns someone to an active location, starting from that location's opening hours. */
export async function addStaffToLocation(
	companyId: string,
	staffId: string,
	locationId: string
): Promise<boolean> {
	return withTenant(companyId, async (tx) => {
		const [person] = await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, staffId));
		const [place] = await tx.select().from(location).where(eq(location.id, locationId));
		if (!person || !place?.isActive) return false;

		await tx
			.insert(staffLocationHours)
			.values({ companyId, staffId, locationId, hours: place.openingHours })
			.onConflictDoNothing();
		return true;
	});
}

export async function updateStaffHours(
	companyId: string,
	staffId: string,
	locationId: string,
	hours: OpeningHours
): Promise<boolean> {
	const rows = await withTenant(companyId, (tx) =>
		tx
			.update(staffLocationHours)
			.set({ hours })
			.where(
				and(eq(staffLocationHours.staffId, staffId), eq(staffLocationHours.locationId, locationId))
			)
			.returning({ staffId: staffLocationHours.staffId })
	);
	return rows.length > 0;
}

export async function removeStaffFromLocation(
	companyId: string,
	staffId: string,
	locationId: string
) {
	await withTenant(companyId, (tx) =>
		tx
			.delete(staffLocationHours)
			.where(
				and(eq(staffLocationHours.staffId, staffId), eq(staffLocationHours.locationId, locationId))
			)
	);
}

export async function addTimeOff(
	companyId: string,
	staffId: string,
	input: TimeOffInput
): Promise<boolean> {
	return withTenant(companyId, async (tx) => {
		const [person] = await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, staffId));
		if (!person) return false;

		await tx.insert(staffTimeOff).values({ companyId, staffId, ...input });
		return true;
	});
}

export async function removeTimeOff(companyId: string, staffId: string, timeOffId: string) {
	await withTenant(companyId, (tx) =>
		tx
			.delete(staffTimeOff)
			.where(and(eq(staffTimeOff.id, timeOffId), eq(staffTimeOff.staffId, staffId)))
	);
}
