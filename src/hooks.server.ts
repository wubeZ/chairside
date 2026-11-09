import { building, dev } from '$app/env';
import { redirect } from '@sveltejs/kit';
import { type Handle, type HandleServerError, sequence } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { auth, CLIENT_IP_HEADER } from '#lib/server/auth.ts';
import { getMembership } from '#lib/server/company.ts';
import { describeError } from '#lib/server/errors.ts';

const AUTH_PATH = '/api/auth';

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

/** Default-deny: any route not explicitly allowed below requires a signed-in company member. */
const handleRouteGuard: Handle = ({ event, resolve }) => {
	const route = event.route.id;
	const { user, membership } = event.locals;

	// No matching route: let SvelteKit render its 404.
	if (!route) return resolve(event);

	if (route.startsWith('/invite/')) return resolve(event);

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

export const handle: Handle = sequence(handleParaglide, handleTheme, handleAuth, handleRouteGuard);
