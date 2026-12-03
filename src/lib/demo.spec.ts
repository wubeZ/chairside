import { describe, expect, it } from 'vitest';
import { isAuthPathAllowedInDemo, isRouteClosedInDemo } from './demo';

describe('isAuthPathAllowedInDemo', () => {
	it.each(['/sign-in/email', '/sign-out', '/get-session'])('allows %s', (path) => {
		expect(isAuthPathAllowedInDemo(path)).toBe(true);
	});

	it.each([
		'/sign-up/email',
		'/change-password',
		'/update-user',
		'/change-email',
		'/request-password-reset',
		'/reset-password',
		'/revoke-other-sessions',
		'/revoke-sessions',
		'/list-sessions',
		'/delete-user',
		// Close variants of allowed paths are refused, not matched loosely.
		'/sign-in/email/',
		'/SIGN-IN/email',
		'',
		'/'
	])('refuses %s', (path) => {
		expect(isAuthPathAllowedInDemo(path)).toBe(false);
	});
});

describe('isRouteClosedInDemo', () => {
	it.each([
		'/(auth)/signup',
		'/(auth)/forgot-password',
		'/(auth)/reset-password',
		'/invite/[token]'
	])('closes %s', (route) => {
		expect(isRouteClosedInDemo(route)).toBe(true);
	});

	it.each(['/(auth)/login', '/', '/book/[slug]', '/(app)/dashboard', '/setup'])(
		'keeps %s open',
		(route) => {
			expect(isRouteClosedInDemo(route)).toBe(false);
		}
	);
});
