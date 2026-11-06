import { sql } from 'drizzle-orm';
import {
	boolean,
	char,
	index,
	jsonb,
	pgEnum,
	pgPolicy,
	pgRole,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';
import type { OpeningHours } from '#lib/opening-hours.ts';
import { user } from './auth.schema';

export * from './auth.schema';

/** Created in the first migration. The app connects as this role; RLS applies to it. */
export const appRole = pgRole('salon_app').existing();

const currentCompanyId = sql`nullif(current_setting('app.company_id', true), '')::uuid`;
const currentUserId = sql`nullif(current_setting('app.user_id', true), '')`;

/** The standard policy for tenant-owned tables: rows are limited to the current company. */
const tenantPolicy = (table: string) =>
	pgPolicy(`${table}_tenant`, {
		for: 'all',
		to: appRole,
		using: sql`company_id = ${currentCompanyId}`,
		withCheck: sql`company_id = ${currentCompanyId}`
	});

const timestamps = {
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	updatedAt: timestamp('updated_at', { withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date())
};

export const company = pgTable(
	'company',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: text('name').notNull(),
		currency: char('currency', { length: 3 }).notNull(),
		locale: text('locale').notNull(),
		...timestamps
	},
	() => [
		pgPolicy('company_tenant', {
			for: 'all',
			to: appRole,
			using: sql`id = ${currentCompanyId}`,
			withCheck: sql`id = ${currentCompanyId}`
		})
	]
);

export const location = pgTable(
	'location',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		address: text('address').notNull().default(''),
		phone: text('phone').notNull().default(''),
		timeZone: text('time_zone').notNull(),
		openingHours: jsonb('opening_hours').$type<OpeningHours>().notNull(),
		isActive: boolean('is_active').notNull().default(true),
		...timestamps
	},
	(t) => [index('location_company_idx').on(t.companyId), tenantPolicy('location')]
);

export const membershipRole = pgEnum('membership_role', ['owner', 'admin']);

export const membership = pgTable(
	'membership',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		role: membershipRole('role').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		// In v1 each person belongs to exactly one company.
		uniqueIndex('membership_user_idx').on(t.userId),
		index('membership_company_idx').on(t.companyId),
		tenantPolicy('membership'),
		pgPolicy('membership_own_read', {
			for: 'select',
			to: appRole,
			using: sql`user_id = ${currentUserId}`
		})
	]
);

export const invitation = pgTable(
	'invitation',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		email: text('email').notNull(),
		tokenHash: text('token_hash').notNull(),
		invitedByUserId: text('invited_by_user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		acceptedAt: timestamp('accepted_at', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		uniqueIndex('invitation_token_idx').on(t.tokenHash),
		uniqueIndex('invitation_pending_email_idx')
			.on(t.companyId, t.email)
			.where(sql`accepted_at is null`),
		tenantPolicy('invitation')
	]
);
