import { twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/svelte';
import { m } from '#lib/paraglide/messages.js';

// Sign-in returns `twoFactorRedirect` when a code is needed, and the login page asks for it.
export const authClient = createAuthClient({ plugins: [twoFactorClient()] });

type AuthError = { status: number; code?: string };

/** Turns a Better Auth error into a translated message, without exposing raw server text. */
export function authErrorMessage(error: AuthError): string {
	if (error.status === 429) return m.error_rate_limited();

	switch (error.code) {
		case 'INVALID_EMAIL_OR_PASSWORD':
			return m.error_invalid_login();
		case 'EMAIL_NOT_VERIFIED':
			return m.error_email_not_verified();
		case 'USER_ALREADY_EXISTS':
		case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
			return m.error_email_taken();
		case 'PASSWORD_TOO_SHORT':
			return m.error_password_short();
		case 'INVALID_EMAIL':
			return m.error_email();
		case 'INVALID_PASSWORD':
			return m.account_wrong_password();
		case 'INVALID_TOKEN':
			return m.reset_invalid();
		case 'INVALID_CODE':
		case 'INVALID_BACKUP_CODE':
			return m.two_factor_wrong_code();
		case 'ACCOUNT_TEMPORARILY_LOCKED':
		case 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE':
			return m.two_factor_locked();
		case 'INVALID_TWO_FACTOR_COOKIE':
			return m.two_factor_expired();
		default:
			return m.error_generic();
	}
}
