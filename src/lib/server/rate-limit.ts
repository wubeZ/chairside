import { RATE_LIMIT_DISABLED } from '$app/env/private';

/**
 * A fixed-window counter per key, in this server's memory. Enough for one server running the
 * pilot; several servers would each count separately, so it would need a shared store then.
 */
export function createRateLimit(options: { max: number; windowMs: number }) {
	const windows = new Map<string, { start: number; count: number }>();

	return {
		/** Counts one request. Returns false once the key is over the limit for this window. */
		take(key: string, now = Date.now()): boolean {
			if (RATE_LIMIT_DISABLED) return true;
			const current = windows.get(key);
			if (!current || now - current.start >= options.windowMs) {
				windows.set(key, { start: now, count: 1 });
				// Old windows are dropped as they're replaced, and the whole map when it grows large.
				if (windows.size > 10_000) windows.clear();
				return true;
			}
			current.count += 1;
			return current.count <= options.max;
		}
	};
}
