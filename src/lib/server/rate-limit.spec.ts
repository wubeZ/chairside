import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ RATE_LIMIT_DISABLED: false }));
const { clientKey, createRateLimit } = await import('./rate-limit');

describe('createRateLimit', () => {
	it('allows up to the limit in a window, per key, and resets after it', () => {
		const limit = createRateLimit({ max: 2, windowMs: 1000 });
		expect(limit.take('a', 0)).toBe(true);
		expect(limit.take('a', 10)).toBe(true);
		expect(limit.take('a', 20)).toBe(false);
		expect(limit.take('b', 20)).toBe(true);
		expect(limit.take('a', 1000)).toBe(true);
	});

	it('drops expired windows, then the oldest, when it grows large', () => {
		const limit = createRateLimit({ max: 1, windowMs: 1000, maxKeys: 3 });
		limit.take('expired', 0);
		limit.take('oldest', 500);
		limit.take('busy', 600);
		expect(limit.take('busy', 700)).toBe(false);

		// Two more keys: the expired window goes first, then the oldest live one.
		limit.take('new-1', 1200);
		limit.take('new-2', 1300);

		// The busy key is still counted, rather than every key starting over.
		expect(limit.take('busy', 1400)).toBe(false);
		expect(limit.take('oldest', 1400)).toBe(true);
	});
});

describe('clientKey', () => {
	it('keeps IPv4 addresses as they are', () => {
		expect(clientKey('203.0.113.7')).toBe('203.0.113.7');
		expect(clientKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
	});

	it('counts IPv6 addresses in the same /64 network as one', () => {
		const key = clientKey('2001:db8:1:2::1');
		expect(clientKey('2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe(key);
		expect(clientKey('2001:0DB8:0001:0002:0:0:0:9')).toBe(key);
		expect(clientKey('2001:db8:1:3::1')).not.toBe(key);
		expect(clientKey('::1')).toBe('0000:0000:0000:0000::/64');
	});
});
