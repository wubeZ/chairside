import { isIPv6 } from 'node:net';
import { RATE_LIMIT_DISABLED } from '$app/env/private';

/**
 * The key for a client address. An IPv6 connection usually holds a whole /64 network, billions
 * of addresses, so IPv6 addresses count by their first 64 bits, as Better Auth's limits do.
 */
export function clientKey(address: string): string {
	if (!isIPv6(address)) return address;
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
	if (mapped) return mapped[1]!;

	const [head = '', tail = ''] = address.toLowerCase().split('::');
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const groups = address.includes('::')
		? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
		: left;
	return `${groups
		.slice(0, 4)
		.map((group) => group.padStart(4, '0'))
		.join(':')}::/64`;
}

/**
 * A fixed-window counter per key, in this server's memory. Enough for one server running the
 * pilot; several servers would each count separately, so it would need a shared store then.
 * Above `maxKeys`, about 10 MB at the default, expired windows are dropped, then the oldest.
 */
export function createRateLimit(options: { max: number; windowMs: number; maxKeys?: number }) {
	const maxKeys = options.maxKeys ?? 100_000;
	const windows = new Map<string, { start: number; count: number }>();

	/** Makes room without resetting keys that are still over their limit. */
	function prune(now: number) {
		for (const [key, window] of windows) {
			if (now - window.start >= options.windowMs) windows.delete(key);
		}
		// Map order is insertion order, and each new window is inserted afresh, so the oldest go first.
		for (const key of windows.keys()) {
			if (windows.size <= maxKeys) break;
			windows.delete(key);
		}
	}

	return {
		/** Counts one request. Returns false once the key is over the limit for this window. */
		take(key: string, now = Date.now()): boolean {
			if (RATE_LIMIT_DISABLED) return true;
			const current = windows.get(key);
			if (!current || now - current.start >= options.windowMs) {
				windows.delete(key);
				windows.set(key, { start: now, count: 1 });
				if (windows.size > maxKeys) prune(now);
				return true;
			}
			current.count += 1;
			return current.count <= options.max;
		}
	};
}
