import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Signed-out visitors see the home page. The route guard has already sent signed-in users
// without a company to /setup, so anyone signed in here has one.
export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, '/dashboard');
};
