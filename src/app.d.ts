import type { auth } from '#lib/server/auth.ts';

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Locals {
			user?: typeof auth.$Infer.Session.user;
			session?: typeof auth.$Infer.Session.session;
			/**
			 * A stylist's `staffId` is their staff record, and a manager's `locationIds` are the
			 * locations they run. Both are null for roles they don't apply to.
			 */
			membership?: {
				companyId: string;
				role: 'owner' | 'admin' | 'stylist' | 'manager';
				staffId: string | null;
				locationIds: string[] | null;
			};
		}

		// interface Error {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
