/** Connection options for nodemailer, read from an `smtp://` or `smtps://` address. */
export type SmtpOptions = {
	host: string;
	port: number;
	/** TLS from the start, as on port 465. */
	secure: boolean;
	/** Refuse to send unless the server switches to TLS, as on port 587. */
	requireTLS: boolean;
	auth?: { user: string; pass: string };
};

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * `smtps://` connects with TLS. `smtp://` must switch to TLS before the password is sent, except
 * on this machine, for a local test server. User names and passwords may be percent-encoded, as
 * API keys often contain characters that URLs reserve.
 */
export function smtpOptions(address: string): SmtpOptions {
	const url = new URL(address);
	const secure = url.protocol === 'smtps:';
	if (!secure && url.protocol !== 'smtp:') throw new Error('SMTP address must use smtp or smtps');
	const user = decodeURIComponent(url.username);
	return {
		host: url.hostname,
		port: url.port ? Number(url.port) : secure ? 465 : 587,
		secure,
		requireTLS: !secure && !LOCAL_HOSTS.has(url.hostname),
		...(user ? { auth: { user, pass: decodeURIComponent(url.password) } } : {})
	};
}

/**
 * The error's codes only, such as "EAUTH 535" for a wrong password. Messages can contain
 * addresses, so they aren't logged.
 */
export function describeSmtpError(error: unknown): string {
	const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown };
	const parts = [code, responseCode].filter(
		(part) => typeof part === 'string' || typeof part === 'number'
	);
	return parts.length > 0 ? parts.join(' ') : 'unknown';
}
