import { describe, expect, it } from 'vitest';
import { describeSmtpError, smtpOptions } from './smtp.ts';

describe('smtpOptions', () => {
	it('uses TLS from the start for smtps, on port 465 by default', () => {
		expect(smtpOptions('smtps://resend:re_123@smtp.resend.com')).toEqual({
			host: 'smtp.resend.com',
			port: 465,
			secure: true,
			requireTLS: false,
			auth: { user: 'resend', pass: 're_123' }
		});
	});

	it('requires a switch to TLS for smtp, on port 587 by default', () => {
		expect(smtpOptions('smtp://user:pass@smtp.example.com')).toMatchObject({
			port: 587,
			secure: false,
			requireTLS: true
		});
	});

	it('allows a plain connection only to this machine', () => {
		expect(smtpOptions('smtp://localhost:2525').requireTLS).toBe(false);
		expect(smtpOptions('smtp://127.0.0.1:2525').requireTLS).toBe(false);
	});

	it('decodes percent-encoded user names and passwords', () => {
		expect(smtpOptions('smtps://apikey:a%2Fb%40c%3D@smtp.example.com:465').auth).toEqual({
			user: 'apikey',
			pass: 'a/b@c='
		});
	});

	it('leaves out login details when there are none', () => {
		expect(smtpOptions('smtp://localhost:2525').auth).toBeUndefined();
	});

	it('rejects other protocols', () => {
		expect(() => smtpOptions('https://smtp.example.com')).toThrow();
	});
});

describe('describeSmtpError', () => {
	it('keeps only the codes, never the message', () => {
		const error = Object.assign(new Error('550 mailbox jane@example.com unavailable'), {
			code: 'EENVELOPE',
			responseCode: 550
		});
		expect(describeSmtpError(error)).toBe('EENVELOPE 550');
		expect(describeSmtpError(new Error('jane@example.com'))).toBe('unknown');
	});
});
