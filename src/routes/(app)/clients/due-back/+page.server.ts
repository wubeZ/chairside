import { requireManager } from '#lib/server/guards.ts';
import { DUE_BACK_WEEKS, listClientsDueBack, type DueBackWeeks } from '#lib/server/due-back.ts';
import { toLocal } from '#lib/server/time.ts';
import type { PageServerLoad } from './$types';

const DEFAULT_WEEKS: DueBackWeeks = 8;

export const load: PageServerLoad = async ({ locals, url }) => {
	const { companyId } = requireManager(locals);

	const requested = Number(url.searchParams.get('weeks'));
	const weeks = (DUE_BACK_WEEKS as readonly number[]).includes(requested)
		? (requested as DueBackWeeks)
		: DEFAULT_WEEKS;

	const rows = await listClientsDueBack(companyId, weeks);

	return {
		weeks,
		weekOptions: [...DUE_BACK_WEEKS],
		clients: rows.map((row) => ({
			id: row.id,
			name: `${row.firstName} ${row.lastName}`.trim(),
			firstName: row.firstName,
			phone: row.phone,
			visits: row.visits,
			// The local date at the location of the last visit; the page formats it.
			lastVisitDate: toLocal(row.lastStartsAt, row.timeZone).date
		}))
	};
};
