import { fail } from '@sveltejs/kit';
import {
	decodeCsv,
	hasNameColumn,
	MAX_CSV_MB,
	parseClientCsv,
	readMapping,
	type ImportFailure,
	type ParsedImport
} from '#lib/server/client-import.ts';
import { importClients, previewClientImport } from '#lib/server/clients.ts';
import { requireTenant } from '#lib/server/guards.ts';
import { m } from '#lib/paraglide/messages.js';
import type { Actions } from './$types';

/** A file can have thousands of bad rows; the page only needs enough to act on. */
const MAX_FAILURES_SHOWN = 100;

const failureReport = (failures: ImportFailure[]) => ({
	failures: failures.slice(0, MAX_FAILURES_SHOWN),
	failureCount: failures.length
});

/** Reads and parses the upload, which the browser re-sends with every step. */
async function readImport(data: FormData): Promise<ParsedImport | { error: string }> {
	const file = data.get('file');
	if (!(file instanceof File) || file.size === 0) return { error: m.import_error_no_file() };
	if (file.size > MAX_CSV_MB * 1024 * 1024) {
		return { error: m.import_error_too_large({ limit: MAX_CSV_MB }) };
	}

	const text = decodeCsv(new Uint8Array(await file.arrayBuffer()));
	return parseClientCsv(text, readMapping(data));
}

export const actions: Actions = {
	preview: async ({ request, locals }) => {
		const { companyId } = requireTenant(locals);

		const parsed = await readImport(await request.formData());
		if ('error' in parsed) return fail(400, { error: parsed.error });

		const { headers, mapping, valid, failures } = parsed;
		const named = hasNameColumn(mapping);
		const { fresh, duplicates } = named
			? await previewClientImport(companyId, valid)
			: { fresh: [], duplicates: 0 };

		return {
			stage: 'preview' as const,
			headers,
			mapping,
			columnError: named ? undefined : m.import_error_no_name_column(),
			ready: fresh.length,
			duplicates,
			sample: fresh.slice(0, 5),
			...failureReport(named ? failures : [])
		};
	},

	import: async ({ request, locals }) => {
		const { companyId } = requireTenant(locals);

		const parsed = await readImport(await request.formData());
		if ('error' in parsed) return fail(400, { error: parsed.error });
		if (!hasNameColumn(parsed.mapping)) {
			return fail(400, { error: m.import_error_no_name_column() });
		}

		const { imported, duplicates } = await importClients(companyId, parsed.valid);

		return {
			stage: 'done' as const,
			imported,
			duplicates,
			...failureReport(parsed.failures)
		};
	}
};
