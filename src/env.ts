import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description:
			'Connection string for the app. Must use the salon_app role, never an owner or superuser, because row-level security does not apply to those.'
	},
	ORIGIN: {
		description: 'The app origin (base URL), e.g. `http://localhost:5173`.',
		schema: (value) => {
			if (!value) throw new Error('ORIGIN must be set');
			return value;
		}
	},
	BETTER_AUTH_SECRET: {
		description: 'Secret used to sign auth tokens. Generate with `openssl rand -base64 32`.',
		schema: (value) => {
			if (!value || value.length < 32) {
				throw new Error('BETTER_AUTH_SECRET must be at least 32 characters');
			}
			return value;
		}
	},
	SMTP_URL: {
		description:
			'Optional: the SMTP server that sends email, as `smtps://user:password@host:465`. Any email provider with SMTP works, such as Resend, Postmark, Amazon SES, Brevo or Mailgun. Without it, invitation and password reset links are shared by hand.',
		schema: (value) => {
			if (!value) return undefined;
			const url = URL.parse(value);
			if (!url || (url.protocol !== 'smtp:' && url.protocol !== 'smtps:')) {
				throw new Error('SMTP_URL must start with smtp:// or smtps://');
			}
			return value;
		}
	},
	EMAIL_FROM: {
		description:
			'The sender for every email, such as `Chairside <hello@example.com>`. Required with SMTP_URL. Use an address on a domain you have verified with the email provider.',
		schema: (value) => value || undefined
	},
	EMAIL_DAILY_LIMIT: {
		description:
			'Optional: how many reminder emails and calendar updates one company can send in 24 hours. Defaults to 500. Raise it for a salon chain that books more than that in a day.',
		schema: (value) => {
			if (!value) return 500;
			const limit = Number(value);
			if (!Number.isInteger(limit) || limit < 1) {
				throw new Error('EMAIL_DAILY_LIMIT must be a whole number above 0');
			}
			return limit;
		}
	},
	ONLINE_BOOKING_HOURLY_LIMIT: {
		description:
			'Optional: how many online bookings one company can receive in an hour. Defaults to 30. Past it, the booking page asks clients to try again later or call. Bookings made by staff are not limited.',
		schema: (value) => {
			if (!value) return 30;
			const limit = Number(value);
			if (!Number.isInteger(limit) || limit < 1) {
				throw new Error('ONLINE_BOOKING_HOURLY_LIMIT must be a whole number above 0');
			}
			return limit;
		}
	},
	EMAIL_DEV_OUTBOX: {
		description:
			'Development and tests only: append outgoing emails to this file instead of sending them.',
		schema: (value) => value || undefined
	},
	DEMO_MODE: {
		description:
			'Public demo only: set to `true` to show the demo login and turn off sign-up, password reset, invitations and account changes, so every visitor can share one account.',
		schema: (value) => value === 'true'
	},
	RATE_LIMIT_DISABLED: {
		description:
			'Tests only: set to `true` so end-to-end tests, which share one client address, are not rate limited.',
		schema: (value) => value === 'true'
	}
});
