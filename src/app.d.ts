import type { User, Session } from 'better-auth';

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Locals {
			user?: User;
			session?: Session;
			/** A stylist's `staffId` is their staff record; it's null for owners and admins. */
			membership?: {
				companyId: string;
				role: 'owner' | 'admin' | 'stylist';
				staffId: string | null;
			};
		}

		// interface Error {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
