import { sql } from 'drizzle-orm';
import { QueryBuilder } from 'drizzle-orm/pg-core';
import { payment } from '#lib/server/db/schema.ts';

export type PaymentMethod = 'cash' | 'card' | 'other';

/** What was paid by one method: the services' share and any tip. */
export type PaymentPart = { method: PaymentMethod; amountMinor: number; tipMinor?: number };

const toNumber = (value: unknown): number | null => (value === null ? null : Number(value));

/**
 * One row per paid appointment, adding up its payment rows. Join to it instead of to `payment`,
 * which has a row per method, so an appointment paid two ways isn't counted twice. `methods` are
 * in the order the enum declares them. The types allow null, because every query left-joins it.
 */
export const paid = new QueryBuilder()
	.select({
		appointmentId: payment.appointmentId,
		// A sum of integers is a bigint, which the driver returns as text.
		amountMinor: sql<number | null>`sum(${payment.amountMinor})`
			.mapWith(toNumber)
			.as('amount_minor'),
		tipMinor: sql<number | null>`sum(${payment.tipMinor})`.mapWith(toNumber).as('tip_minor'),
		// Every row of an appointment has the company's currency, so any of them will do.
		currency: sql<string | null>`min(${payment.currency})`.as('currency'),
		methods: sql<
			PaymentMethod[] | null
		>`array_agg(${payment.method}::text order by ${payment.method})`.as('methods')
	})
	.from(payment)
	.groupBy(payment.appointmentId)
	.as('paid');
