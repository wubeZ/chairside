import { DEMO_MODE } from '$app/env/private';
import { DEMO_EMAIL, DEMO_PASSWORD } from '#lib/demo.ts';
import type { LayoutServerLoad } from './$types';

/** In the public demo, every page knows it, and the login page shows the shared login. */
export const load: LayoutServerLoad = () => ({
	demo: DEMO_MODE ? { email: DEMO_EMAIL, password: DEMO_PASSWORD } : null
});
