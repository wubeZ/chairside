import { recordEvent } from '#lib/server/audit.ts';
import { listAllClients } from '#lib/server/clients.ts';
import { csvResponse, toCsv } from '#lib/server/csv.ts';
import { withTenant } from '#lib/server/db/tenant.ts';
import { requireOwner } from '#lib/server/guards.ts';
import { m } from '#lib/paraglide/messages.js';
import type { RequestHandler } from './$types';

/**
 * Every client as a CSV, owners only, because it's a bulk copy of personal data. The column
 * names match what the client import recognises, so the file imports straight back in.
 */
export const GET: RequestHandler = async ({ locals }) => {
	const { companyId, user } = requireOwner(locals);
	const clients = await listAllClients(companyId);

	await withTenant(companyId, (tx) =>
		recordEvent(tx, companyId, { id: user.id, name: user.name }, 'clients_exported', companyId)
	);

	const csv = toCsv(
		[
			m.csv_first_name(),
			m.csv_last_name(),
			m.csv_email(),
			m.csv_phone(),
			m.csv_allergies(),
			m.csv_preferences(),
			m.csv_archived(),
			m.csv_added()
		],
		clients.map((client) => [
			client.firstName,
			client.lastName,
			client.email,
			client.phone,
			client.allergies,
			client.preferences,
			client.archivedAt ? m.csv_yes() : m.csv_no(),
			client.createdAt.toISOString().slice(0, 10)
		])
	);

	return csvResponse(`clients-${new Date().toISOString().slice(0, 10)}.csv`, csv);
};
