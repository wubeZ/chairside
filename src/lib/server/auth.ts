import { hash, verify } from '@node-rs/argon2';
import { betterAuth } from 'better-auth/minimal';
import { createAuthMiddleware, isAPIError } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { twoFactor } from 'better-auth/plugins/two-factor';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { BETTER_AUTH_SECRET, DEMO_MODE, ORIGIN, RATE_LIMIT_DISABLED } from '$app/env/private';
import { getRequestEvent } from '$app/server';
import { db } from '#lib/server/db/index.ts';
import { canSendEmail, sendEmail } from '#lib/server/email.ts';
import { noteTwoFactorChange, TWO_FACTOR_CHANGES } from '#lib/server/two-factor-events.ts';
import { m } from '#lib/paraglide/messages.js';

/**
 * Set by the auth hook from SvelteKit's resolved client address, replacing anything the
 * client sent. Rate limiting keys on it, so it must not be spoofable.
 */
export const CLIENT_IP_HEADER = 'x-salon-client-ip';

/**
 * New accounts confirm their email address once emails can reach them. Without an email
 * provider, nobody could, so sign-up stays as it was. The demo has no sign-up.
 */
export const VERIFY_EMAILS = canSendEmail() && !DEMO_MODE;

/** Sends without waiting, so response time does not reveal whether an account exists. */
function sendInBackground(email: Parameters<typeof sendEmail>[0], what: string) {
	sendEmail(email).catch(() => console.error(`Failed to send ${what} email`));
}

/**
 * Better Auth's rate limiter only runs for requests through its HTTP handler, not for
 * direct `auth.api.*` calls. Sign-in, sign-up and password reset must go through the handler.
 */
export const auth = betterAuth({
	baseURL: ORIGIN,
	secret: BETTER_AUTH_SECRET,
	database: drizzleAdapter(db, { provider: 'pg' }),
	emailAndPassword: {
		enabled: true,
		// The hooks already refuse sign-up in the demo. This also covers direct `auth.api` calls.
		disableSignUp: DEMO_MODE,
		minPasswordLength: 10,
		maxPasswordLength: 128,
		// Also means signing up with an address that has an account looks the same as a new one.
		requireEmailVerification: VERIFY_EMAILS,
		onExistingUserSignUp: async ({ user }) => {
			sendInBackground(
				{
					to: user.email,
					subject: m.email_existing_subject(),
					text: m.email_existing_body({ url: `${ORIGIN}/login` })
				},
				'existing account'
			);
		},
		revokeSessionsOnPasswordReset: true,
		resetPasswordTokenExpiresIn: 60 * 60,
		password: {
			// @node-rs/argon2 defaults to Argon2id.
			hash: (password) => hash(password),
			verify: ({ hash: stored, password }) => verify(stored, password)
		},
		sendResetPassword: async ({ user, url }) => {
			sendInBackground(
				{ to: user.email, subject: m.email_reset_subject(), text: m.email_reset_body({ url }) },
				'password reset'
			);
		}
	},
	emailVerification: {
		sendOnSignUp: VERIFY_EMAILS,
		// Signing in before confirming sends a fresh link, in case the first one was lost.
		sendOnSignIn: VERIFY_EMAILS,
		autoSignInAfterVerification: true,
		expiresIn: 24 * 60 * 60,
		sendVerificationEmail: async ({ user, url }) => {
			sendInBackground(
				{ to: user.email, subject: m.email_verify_subject(), text: m.email_verify_body({ url }) },
				'verification'
			);
		}
	},
	databaseHooks: {
		user: {
			create: {
				// Without an email provider, nobody can confirm their address, so new accounts count
				// as confirmed, as accounts from before email did. An unconfirmed account's
				// confirmation link signs it in without asking for the second factor, so every
				// account that can sign in has to be confirmed already.
				before: async (user) => ({
					data: { ...user, emailVerified: user.emailVerified || !VERIFY_EMAILS }
				})
			}
		}
	},
	hooks: {
		after: createAuthMiddleware(async (ctx) => {
			const change = TWO_FACTOR_CHANGES[ctx.path];
			const user = ctx.context.session?.user;
			if (!change || !user || isAPIError(ctx.context.returned)) return;
			// The change is saved by now, so a failure here mustn't turn its response into an error.
			await noteTwoFactorChange(user, change).catch(() =>
				console.error('Failed to record a two-factor change')
			);
		})
	},
	advanced: {
		ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] }
	},
	rateLimit: {
		enabled: !RATE_LIMIT_DISABLED,
		storage: 'database',
		window: 60,
		max: 100,
		customRules: {
			'/sign-in/email': { window: 60, max: 10 },
			'/sign-up/email': { window: 60, max: 5 },
			'/send-verification-email': { window: 300, max: 3 },
			'/request-password-reset': { window: 300, max: 3 },
			'/reset-password': { window: 60, max: 5 },
			'/change-password': { window: 60, max: 5 }
		}
	},
	plugins: [
		// Authenticator apps only. Codes by email would depend on an email provider, and there is
		// no "trust this device" option, because salons often share one tablet at the desk.
		twoFactor({
			issuer: m.app_name(),
			// Better Auth's default is 3 tries in 10 seconds. After 10 wrong codes in a row, the
			// account is locked for 15 minutes.
			accountLockout: { maxFailedAttempts: 10, durationSeconds: 15 * 60 }
		}),
		sveltekitCookies(getRequestEvent) // must stay last
	]
});
