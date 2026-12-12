import { sql } from 'drizzle-orm';
import {
	boolean,
	char,
	check,
	date,
	doublePrecision,
	foreignKey,
	index,
	integer,
	jsonb,
	pgEnum,
	pgPolicy,
	pgRole,
	pgTable,
	primaryKey,
	smallint,
	text,
	time,
	timestamp,
	unique,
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

/*
 * Foreign key checks ignore row-level security, so a plain reference could link a row to
 * another company's data. References between tenant-owned tables therefore include company_id,
 * which needs a matching unique constraint on (company_id, id) on the parent table.
 */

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
		/** ISO weekday the week starts on: 1 Monday, 6 Saturday, 7 Sunday. */
		weekStart: smallint('week_start').notNull().default(1),
		// Online booking. The public page is /book/<booking_slug>, and only while it's enabled.
		bookingEnabled: boolean('booking_enabled').notNull().default(false),
		bookingSlug: text('booking_slug'),
		/** How soon a client can book, from now. */
		bookingMinNoticeMinutes: integer('booking_min_notice_minutes').notNull().default(120),
		/** How far ahead a client can book. */
		bookingMaxDaysAhead: integer('booking_max_days_ahead').notNull().default(60),
		/** Clients can cancel online until this long before the appointment. */
		bookingCancelCutoffHours: integer('booking_cancel_cutoff_hours').notNull().default(24),
		/** How long before an appointment its reminder email goes out. Null means no reminders. */
		reminderEmailHours: smallint('reminder_email_hours'),
		...timestamps
	},
	(t) => [
		check('company_week_start', sql`${t.weekStart} in (1, 6, 7)`),
		uniqueIndex('company_booking_slug_key').on(t.bookingSlug),
		check('company_booking_slug_format', sql`booking_slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'`),
		check(
			'company_booking_limits',
			sql`booking_min_notice_minutes between 0 and 10080 and booking_max_days_ahead between 1 and 365 and booking_cancel_cutoff_hours between 0 and 168`
		),
		check('company_reminder_email_hours', sql`reminder_email_hours between 1 and 72`),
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
		// The map pin, set by the owner. Null until a pin is placed.
		latitude: doublePrecision('latitude'),
		longitude: doublePrecision('longitude'),
		isActive: boolean('is_active').notNull().default(true),
		...timestamps
	},
	(t) => [
		unique('location_company_id_key').on(t.companyId, t.id),
		index('location_company_idx').on(t.companyId),
		tenantPolicy('location')
	]
);

/**
 * Owners and admins see everything in their company. A manager runs chosen locations, listed in
 * `membership_location`. A stylist signs in to see their own schedule, and is linked to their
 * staff record.
 */
export const membershipRole = pgEnum('membership_role', ['owner', 'admin', 'stylist', 'manager']);

/**
 * A stylist's login is linked to their staff record, and only a stylist's is. Compared as text,
 * because Postgres won't use an enum value in the transaction that adds it.
 */
const stylistLinkCheck = (table: string) =>
	check(`${table}_stylist_staff`, sql`(role::text = 'stylist') = (staff_id is not null)`);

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
		staffId: uuid('staff_id'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		// In v1 each person belongs to exactly one company.
		uniqueIndex('membership_user_idx').on(t.userId),
		index('membership_company_idx').on(t.companyId),
		// One login per stylist.
		uniqueIndex('membership_staff_idx').on(t.staffId),
		unique('membership_company_id_key').on(t.companyId, t.id),
		foreignKey({
			name: 'membership_staff_fk',
			columns: [t.companyId, t.staffId],
			foreignColumns: [staff.companyId, staff.id]
		}).onDelete('cascade'),
		stylistLinkCheck('membership'),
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
		/** The role the invitee gets: admin or stylist, never owner. */
		role: membershipRole('role').notNull().default('admin'),
		staffId: uuid('staff_id'),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		acceptedAt: timestamp('accepted_at', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		uniqueIndex('invitation_token_idx').on(t.tokenHash),
		uniqueIndex('invitation_pending_email_idx')
			.on(t.companyId, t.email)
			.where(sql`accepted_at is null`),
		foreignKey({
			name: 'invitation_staff_fk',
			columns: [t.companyId, t.staffId],
			foreignColumns: [staff.companyId, staff.id]
		}).onDelete('cascade'),
		stylistLinkCheck('invitation'),
		check('invitation_not_owner', sql`role::text <> 'owner'`),
		unique('invitation_company_id_key').on(t.companyId, t.id),
		tenantPolicy('invitation')
	]
);

/** The locations a manager runs. Owners, admins and stylists have none. */
export const membershipLocation = pgTable(
	'membership_location',
	{
		companyId: uuid('company_id').notNull(),
		membershipId: uuid('membership_id').notNull(),
		locationId: uuid('location_id').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.membershipId, t.locationId] }),
		foreignKey({
			name: 'membership_location_membership_fk',
			columns: [t.companyId, t.membershipId],
			foreignColumns: [membership.companyId, membership.id]
		}).onDelete('cascade'),
		foreignKey({
			name: 'membership_location_location_fk',
			columns: [t.companyId, t.locationId],
			foreignColumns: [location.companyId, location.id]
		}).onDelete('cascade'),
		tenantPolicy('membership_location'),
		// A manager reads their own locations when signing in, before a tenant is chosen.
		pgPolicy('membership_location_own_read', {
			for: 'select',
			to: appRole,
			using: sql`exists (select 1 from membership m where m.id = membership_id and m.user_id = ${currentUserId})`
		})
	]
);

/** The locations an invited manager will run, copied to `membership_location` on accepting. */
export const invitationLocation = pgTable(
	'invitation_location',
	{
		companyId: uuid('company_id').notNull(),
		invitationId: uuid('invitation_id').notNull(),
		locationId: uuid('location_id').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.invitationId, t.locationId] }),
		foreignKey({
			name: 'invitation_location_invitation_fk',
			columns: [t.companyId, t.invitationId],
			foreignColumns: [invitation.companyId, invitation.id]
		}).onDelete('cascade'),
		foreignKey({
			name: 'invitation_location_location_fk',
			columns: [t.companyId, t.locationId],
			foreignColumns: [location.companyId, location.id]
		}).onDelete('cascade'),
		tenantPolicy('invitation_location')
	]
);

export const service = pgTable(
	'service',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		category: text('category').notNull(),
		// Minor units of the company's currency, which locks once a service exists.
		priceMinor: integer('price_minor').notNull(),
		durationMinutes: integer('duration_minutes').notNull(),
		/** Time after the service when the stylist stays blocked, such as cleanup after colour. */
		bufferMinutes: integer('buffer_minutes').notNull().default(0),
		/** Whether clients can choose it on the online booking page. */
		bookableOnline: boolean('bookable_online').notNull().default(true),
		isActive: boolean('is_active').notNull().default(true),
		...timestamps
	},
	(t) => [
		unique('service_company_id_key').on(t.companyId, t.id),
		index('service_company_idx').on(t.companyId),
		check('service_price_not_negative', sql`price_minor >= 0`),
		check('service_duration_positive', sql`duration_minutes > 0`),
		check('service_buffer_range', sql`buffer_minutes between 0 and 120`),
		tenantPolicy('service')
	]
);

export const staff = pgTable(
	'staff',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		title: text('title').notNull().default(''),
		email: text('email').notNull().default(''),
		phone: text('phone').notNull().default(''),
		/** Whether clients can choose this stylist on the online booking page. */
		bookableOnline: boolean('bookable_online').notNull().default(true),
		isActive: boolean('is_active').notNull().default(true),
		// Which of the eight stylist colours to use. Stored, so colours never move between people.
		colorIndex: integer('color_index').notNull().default(0),
		...timestamps
	},
	(t) => [
		unique('staff_company_id_key').on(t.companyId, t.id),
		index('staff_company_idx').on(t.companyId),
		tenantPolicy('staff')
	]
);

export const staffService = pgTable(
	'staff_service',
	{
		companyId: uuid('company_id').notNull(),
		staffId: uuid('staff_id').notNull(),
		serviceId: uuid('service_id').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.staffId, t.serviceId] }),
		foreignKey({
			name: 'staff_service_staff_fk',
			columns: [t.companyId, t.staffId],
			foreignColumns: [staff.companyId, staff.id]
		}).onDelete('cascade'),
		foreignKey({
			name: 'staff_service_service_fk',
			columns: [t.companyId, t.serviceId],
			foreignColumns: [service.companyId, service.id]
		}).onDelete('cascade'),
		tenantPolicy('staff_service')
	]
);

/** A row means the stylist works at that location; `hours` are local to the location. */
export const staffLocationHours = pgTable(
	'staff_location_hours',
	{
		companyId: uuid('company_id').notNull(),
		staffId: uuid('staff_id').notNull(),
		locationId: uuid('location_id').notNull(),
		hours: jsonb('hours').$type<OpeningHours>().notNull(),
		...timestamps
	},
	(t) => [
		primaryKey({ columns: [t.staffId, t.locationId] }),
		foreignKey({
			name: 'staff_location_hours_staff_fk',
			columns: [t.companyId, t.staffId],
			foreignColumns: [staff.companyId, staff.id]
		}).onDelete('cascade'),
		foreignKey({
			name: 'staff_location_hours_location_fk',
			columns: [t.companyId, t.locationId],
			foreignColumns: [location.companyId, location.id]
		}).onDelete('cascade'),
		tenantPolicy('staff_location_hours')
	]
);

/**
 * Whole days, inclusive, or part of one day. Dates and times are local to whichever location the
 * stylist is working at, so 14:00 means 2 PM there.
 */
export const staffTimeOff = pgTable(
	'staff_time_off',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id').notNull(),
		staffId: uuid('staff_id').notNull(),
		startDate: date('start_date', { mode: 'string' }).notNull(),
		endDate: date('end_date', { mode: 'string' }).notNull(),
		/** Both set for part of a day, which also needs start_date = end_date. Both null for whole days. */
		startTime: time('start_time'),
		endTime: time('end_time'),
		note: text('note').notNull().default(''),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		foreignKey({
			name: 'staff_time_off_staff_fk',
			columns: [t.companyId, t.staffId],
			foreignColumns: [staff.companyId, staff.id]
		}).onDelete('cascade'),
		index('staff_time_off_staff_idx').on(t.staffId),
		check('staff_time_off_range', sql`end_date >= start_date`),
		check(
			'staff_time_off_part_day',
			sql`(start_time is null and end_time is null) or (start_time is not null and end_time is not null and start_date = end_date and end_time > start_time)`
		),
		tenantPolicy('staff_time_off')
	]
);

export const client = pgTable(
	'client',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		firstName: text('first_name').notNull(),
		lastName: text('last_name').notNull().default(''),
		email: text('email').notNull().default(''),
		phone: text('phone').notNull().default(''),
		preferences: text('preferences').notNull().default(''),
		allergies: text('allergies').notNull().default(''),
		/** Whether the client gets reminder emails, when the salon sends them. */
		emailReminders: boolean('email_reminders').notNull().default(true),
		archivedAt: timestamp('archived_at', { withTimezone: true }),
		// Set when personal details were erased. The row stays so past revenue stays correct.
		deletedAt: timestamp('deleted_at', { withTimezone: true }),
		...timestamps
	},
	(t) => [
		unique('client_company_id_key').on(t.companyId, t.id),
		index('client_company_idx').on(t.companyId),
		tenantPolicy('client')
	]
);

export const formulaNote = pgTable(
	'formula_note',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id').notNull(),
		clientId: uuid('client_id').notNull(),
		// Optional: with a null staff_id the composite reference isn't checked.
		staffId: uuid('staff_id'),
		visitDate: date('visit_date', { mode: 'string' }).notNull(),
		formula: text('formula').notNull().default(''),
		notes: text('notes').notNull().default(''),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		foreignKey({
			name: 'formula_note_client_fk',
			columns: [t.companyId, t.clientId],
			foreignColumns: [client.companyId, client.id]
		}).onDelete('cascade'),
		foreignKey({
			name: 'formula_note_staff_fk',
			columns: [t.companyId, t.staffId],
			foreignColumns: [staff.companyId, staff.id]
			// Staff are deactivated, never deleted, so this only fires when a company is deleted.
		}).onDelete('cascade'),
		index('formula_note_client_idx').on(t.clientId, t.visitDate),
		tenantPolicy('formula_note')
	]
);

export const appointmentSource = pgEnum('appointment_source', ['staff', 'online']);

export const appointmentStatus = pgEnum('appointment_status', [
	'booked',
	'completed',
	'cancelled',
	'no_show'
]);

/**
 * A database exclusion constraint, added by hand in a migration because Drizzle can't express
 * it, stops a stylist having two booked or completed appointments that overlap at any location.
 * The foreign keys cascade only for deleting a whole company or client: locations, staff and
 * services are deactivated rather than deleted.
 */
export const appointment = pgTable(
	'appointment',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id').notNull(),
		locationId: uuid('location_id').notNull(),
		clientId: uuid('client_id').notNull(),
		staffId: uuid('staff_id').notNull(),
		startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
		endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
		/** The buffer after the appointment, captured at booking from its longest service buffer. */
		bufferMinutes: integer('buffer_minutes').notNull().default(0),
		/**
		 * When the stylist is free again: ends_at plus the buffer. A trigger keeps it in step, so
		 * any insert gets it right; the double-booking rule uses it. The app never sets it.
		 */
		blockedUntil: timestamp('blocked_until', { withTimezone: true })
			.notNull()
			.$default(() => new Date(0)),
		status: appointmentStatus('status').notNull().default('booked'),
		/** Who made the booking: salon staff, or the client on the online booking page. */
		source: appointmentSource('source').notNull().default('staff'),
		/** SHA-256 of the secret in an online booking's cancellation link. Never the secret itself. */
		cancelTokenHash: text('cancel_token_hash'),
		notes: text('notes').notNull().default(''),
		// When someone marked the reminder as sent. Cleared when the appointment moves.
		reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
		// When the reminder email went out. Cleared when the appointment moves, so it goes again.
		reminderEmailedAt: timestamp('reminder_emailed_at', { withTimezone: true }),
		/**
		 * The client's calendar entry, for online bookings whose confirmation email went out.
		 * Null means the client has no entry to keep current. Each update raises the sequence,
		 * as calendar apps expect, and the version is what the client was last sent.
		 */
		calendarSequence: integer('calendar_sequence'),
		calendarVersion: text('calendar_version'),
		/** Changed since the client's calendar entry was last updated. */
		calendarPending: boolean('calendar_pending').notNull().default(false),
		...timestamps
	},
	(t) => [
		unique('appointment_company_id_key').on(t.companyId, t.id),
		foreignKey({
			name: 'appointment_location_fk',
			columns: [t.companyId, t.locationId],
			foreignColumns: [location.companyId, location.id]
		}).onDelete('cascade'),
		foreignKey({
			name: 'appointment_client_fk',
			columns: [t.companyId, t.clientId],
			foreignColumns: [client.companyId, client.id]
		}).onDelete('cascade'),
		foreignKey({
			name: 'appointment_staff_fk',
			columns: [t.companyId, t.staffId],
			foreignColumns: [staff.companyId, staff.id]
		}).onDelete('cascade'),
		index('appointment_location_start_idx').on(t.locationId, t.startsAt),
		// Reports and the dashboard across all of a company's locations.
		index('appointment_company_start_idx').on(t.companyId, t.startsAt),
		// For the hourly limit on online bookings.
		index('appointment_online_created_idx')
			.on(t.companyId, t.createdAt)
			.where(sql`${t.source} = 'online'`),
		index('appointment_client_start_idx').on(t.clientId, t.startsAt),
		index('appointment_calendar_pending_idx')
			.on(t.companyId)
			.where(sql`calendar_pending`),
		check('appointment_ends_after_start', sql`ends_at > starts_at`),
		check('appointment_buffer_range', sql`buffer_minutes between 0 and 120`),
		tenantPolicy('appointment')
	]
);

/** Price and duration are captured at booking, so later menu changes don't rewrite history. */
export const appointmentService = pgTable(
	'appointment_service',
	{
		companyId: uuid('company_id').notNull(),
		appointmentId: uuid('appointment_id').notNull(),
		serviceId: uuid('service_id').notNull(),
		priceMinor: integer('price_minor').notNull(),
		durationMinutes: integer('duration_minutes').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.appointmentId, t.serviceId] }),
		foreignKey({
			name: 'appointment_service_appointment_fk',
			columns: [t.companyId, t.appointmentId],
			foreignColumns: [appointment.companyId, appointment.id]
		}).onDelete('cascade'),
		foreignKey({
			name: 'appointment_service_service_fk',
			columns: [t.companyId, t.serviceId],
			foreignColumns: [service.companyId, service.id]
		}).onDelete('cascade'),
		tenantPolicy('appointment_service')
	]
);

export const paymentMethod = pgEnum('payment_method', ['cash', 'card', 'other']);

/**
 * A manual record of what was paid. No payment provider is involved. An appointment has one row
 * per method used, so a bill split between card and cash is two rows. `amount_minor` is for the
 * services and counts as revenue; `tip_minor` is the tip paid by that method, kept apart.
 */
export const payment = pgTable(
	'payment',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id').notNull(),
		appointmentId: uuid('appointment_id').notNull(),
		amountMinor: integer('amount_minor').notNull(),
		tipMinor: integer('tip_minor').notNull().default(0),
		currency: char('currency', { length: 3 }).notNull(),
		method: paymentMethod('method').notNull(),
		recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		unique('payment_appointment_method_key').on(t.appointmentId, t.method),
		foreignKey({
			name: 'payment_appointment_fk',
			columns: [t.companyId, t.appointmentId],
			foreignColumns: [appointment.companyId, appointment.id]
		}).onDelete('cascade'),
		check('payment_amount_not_negative', sql`amount_minor >= 0`),
		check('payment_tip_not_negative', sql`tip_minor >= 0`),
		tenantPolicy('payment')
	]
);

/**
 * Reminder emails and calendar updates sent in the last two days, for the daily limits. The
 * address is kept only as a keyed hash, so the table holds no contact details.
 */
export const automaticEmail = pgTable(
	'automatic_email',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		recipientKey: text('recipient_key').notNull(),
		sentAt: timestamp('sent_at', { withTimezone: true }).notNull()
	},
	(t) => [
		index('automatic_email_company_idx').on(t.companyId, t.sentAt),
		index('automatic_email_recipient_idx').on(t.companyId, t.recipientKey, t.sentAt),
		tenantPolicy('automatic_email')
	]
);

export const auditAction = pgEnum('audit_action', [
	'payment_recorded',
	'payment_removed',
	'client_exported',
	'client_deleted',
	'clients_exported',
	'two_factor_reset',
	'two_factor_disabled',
	'backup_codes_generated'
]);

export type AuditDetails = {
	amountMinor?: number;
	tipMinor?: number;
	currency?: string;
	/** One method, in events recorded before payments could be split. */
	method?: string;
	methods?: string[];
	/** The team member an account change was made for. Never a client. */
	memberName?: string;
};

/**
 * An append-only record of sensitive actions. The app role can only read and add rows: a
 * migration revokes update and delete. Details never include client information.
 */
export const auditEvent = pgTable(
	'audit_event',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		companyId: uuid('company_id')
			.notNull()
			.references(() => company.id, { onDelete: 'cascade' }),
		actorUserId: text('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
		// Kept as text, so the record still names someone whose account has gone.
		actorName: text('actor_name').notNull(),
		action: auditAction('action').notNull(),
		targetId: uuid('target_id').notNull(),
		details: jsonb('details').$type<AuditDetails>().notNull().default({}),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		index('audit_event_company_idx').on(t.companyId, t.createdAt),
		index('audit_event_target_idx').on(t.targetId),
		pgPolicy('audit_event_read', {
			for: 'select',
			to: appRole,
			using: sql`company_id = ${currentCompanyId}`
		}),
		pgPolicy('audit_event_add', {
			for: 'insert',
			to: appRole,
			withCheck: sql`company_id = ${currentCompanyId}`
		})
	]
);
