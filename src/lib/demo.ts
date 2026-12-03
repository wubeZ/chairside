/**
 * The public demo, which runs with DEMO_MODE=true. Every visitor signs in to one shared account,
 * so anything that would let one visitor lock out the others, or collect strangers' details, is
 * turned off. The demo data resets every night. These values are public on purpose:
 * scripts/seed-demo.mjs creates the account with them.
 */
export const DEMO_EMAIL = 'demo@example.com';
export const DEMO_PASSWORD = 'demo-salon-password';

/**
 * Better Auth endpoints, after /api/auth, that stay open in the demo. Everything else, including
 * sign-up, password changes and resets, profile changes and ending other sessions, is refused.
 * Listing what's allowed means an endpoint added by a Better Auth upgrade starts out closed.
 */
const DEMO_AUTH_PATHS = new Set(['/sign-in/email', '/sign-out', '/get-session']);

export function isAuthPathAllowedInDemo(path: string): boolean {
	return DEMO_AUTH_PATHS.has(path);
}

/** Pages with nothing to do in the demo. The route guard sends them to the login page. */
const DEMO_CLOSED_ROUTES = new Set([
	'/(auth)/signup',
	'/(auth)/forgot-password',
	'/(auth)/reset-password',
	'/invite/[token]'
]);

export function isRouteClosedInDemo(routeId: string): boolean {
	return DEMO_CLOSED_ROUTES.has(routeId);
}
