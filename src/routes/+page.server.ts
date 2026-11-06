import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// The route guard has already sent anyone without a company to /login or /setup.
export const load: PageServerLoad = () => redirect(303, '/dashboard');
