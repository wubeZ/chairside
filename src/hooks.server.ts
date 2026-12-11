import { building, dev } from '$app/env';
import { DEMO_MODE } from '$app/env/private';
import { json, redirect } from '@sveltejs/kit';
import {
	type Handle,
	type HandleServerError,
	type ServerInit,
	sequence
} from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { isAuthPathAllowedInDemo, isRouteClosedInDemo } from '#lib/demo.ts';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { auth, CLIENT_IP_HEADER } from '#lib/server/auth.ts';
import { getMembership } from '#lib/server/company.ts';
import { describeError } from '#lib/server/errors.ts';
import { startReminderSchedule } from '#lib/server/reminder-schedule.ts';
import { m } from '#lib/paraglide/messages.js';

const AUTH_PATH = '/api/auth';

export const init: ServerInit = () => {
	if (!building) startReminderSchedule();
};

/** Must match the cookie ThemeToggle sets. Anything unrecognised means "follow the device". */
const THEME_COOKIE = 'theme';
const THEMES = new Set(['light', 'dark']);

const handleParaglide: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request, locale }) => {
		return resolve(
			{ ...event, request },
			{
				transformPageChunk: ({ html }) =>
					html
						.replace('%paraglide.lang%', locale)
						.replace('%paraglide.dir%', getTextDirection(locale))
			}
		);
	});

const handleAuth: Handle = async ({ event, resolve }) => {
	if (event.url.pathname.startsWith(AUTH_PATH)) {
		// In the public demo, everyone shares one account, so only signing in and out stays open.
		const path = event.url.pathname.slice(AUTH_PATH.length);
		if (DEMO_MODE && !isAuthPathAllowedInDemo(path)) {
			return json({ code: 'DEMO_MODE', message: m.demo_action_blocked() }, { status: 403 });
		}

		// Replace any client-sent value, so rate limiting can't be dodged by spoofing the header.
		const headers = new Headers(event.request.headers);
		headers.set(CLIENT_IP_HEADER, event.getClientAddress());
		const request = new Request(event.request, { headers });
		return svelteKitHandler({ event: { ...event, request }, resolve, auth, building });
	}

	const session = await auth.api.getSession({ headers: event.request.headers });
	if (session) {
		event.locals.session = session.session;
		event.locals.user = session.user;
		event.locals.membership = (await getMembership(session.user.id)) ?? undefined;
	}

	return svelteKitHandler({ event, resolve, auth, building });
};

const STYLIST_ROUTES = new Set([
	'/(app)/calendar',
	'/(app)/calendar/[id]',
	'/(app)/account',
	'/(app)/switch-location'
]);

/** Running their own locations: no services, locations, company settings or team. */
const MANAGER_ROUTES = new Set([
	...STYLIST_ROUTES,
	'/(app)/dashboard',
	'/(app)/calendar/new',
	'/(app)/calendar/day-sheet',
	'/(app)/calendar/client-search',
	'/(app)/calendar/free-times',
	'/(app)/clients',
	'/(app)/clients/new',
	'/(app)/clients/due-back',
	'/(app)/clients/[id]',
	'/(app)/clients/[id]/edit',
	'/(app)/reminders',
	'/(app)/reports',
	'/(app)/reports/export.csv',
	'/(app)/staff',
	'/(app)/staff/new',
	'/(app)/staff/[id]'
]);

/** Default-deny: any route not explicitly allowed below requires a signed-in company member. */
const handleRouteGuard: Handle = ({ event, resolve }) => {
	const route = event.route.id;
	const { user, membership } = event.locals;

	// No matching route: let SvelteKit render its 404.
	if (!route) return resolve(event);

	if (DEMO_MODE && isRouteClosedInDemo(route)) redirect(303, '/login');

	if (route === '/health' || route.startsWith('/invite/')) return resolve(event);

	// Salons' public online booking pages. They work the same signed in or out.
	if (route.startsWith('/book/')) return resolve(event);

	// The home page is public. Signed-in users are sent on to their dashboard by its load.
	if (route === '/' && !user) return resolve(event);

	if (route.startsWith('/(auth)/')) {
		if (user) redirect(303, '/');
		return resolve(event);
	}

	if (!user) redirect(303, '/login');

	if (route === '/setup') {
		if (membership) redirect(303, '/dashboard');
		return resolve(event);
	}

	if (!membership) redirect(303, '/setup');

	// Stylists only see their own schedule. Anything not listed is closed to them, and the pages
	// listed check what each stylist may see.
	if (membership.role === 'stylist' && !STYLIST_ROUTES.has(route)) redirect(303, '/calendar');
	if (membership.role === 'manager' && !MANAGER_ROUTES.has(route)) redirect(303, '/dashboard');

	return resolve(event);
};

/**
 * Replaces SvelteKit's default logging, which prints the whole error. Database error messages
 * include query parameters, which can be client details. Development data is disposable, so
 * full errors are still shown there.
 */
export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;

	if (dev) console.error(error);
	else console.error(`Error on ${event.route.id ?? 'unknown route'}: ${describeError(error)}`);
};

/** Renders the saved theme on the server, so the page never flashes the wrong one. */
const handleTheme: Handle = ({ event, resolve }) => {
	const saved = event.cookies.get(THEME_COOKIE) ?? '';
	const theme = THEMES.has(saved) ? saved : '';
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%chairside.theme%', theme)
	});
};

/**
 * Standard protections, on every response the app returns. The content security policy is in
 * vite.config.ts. Redirects thrown by the route guard are built by SvelteKit after this runs, so
 * they go without. A redirect has no content to protect, and the page it leads to has them all.
 */
const SECURITY_HEADERS: Record<string, string> = {
	'X-Content-Type-Options': 'nosniff',
	'X-Frame-Options': 'DENY',
	'Referrer-Policy': 'strict-origin-when-cross-origin',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
	'Cross-Origin-Opener-Policy': 'same-origin',
	// Browsers only honour this over HTTPS, so it's harmless in local development.
	'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'
};

const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	try {
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value);
		return response;
	} catch {
		// Some responses, such as redirects from libraries, have read-only headers.
		const copy = new Response(response.body, response);
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) copy.headers.set(name, value);
		return copy;
	}
};

export const handle: Handle = sequence(
	handleSecurityHeaders,
	handleParaglide,
	handleTheme,
	handleAuth,
	handleRouteGuard
);
