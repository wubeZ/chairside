import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ RATE_LIMIT_DISABLED: false }));
const { createRateLimit } = await import('./rate-limit');

describe('createRateLimit', () => {
	it('allows up to the limit in a window, per key, and resets after it', () => {
		const limit = createRateLimit({ max: 2, windowMs: 1000 });
		expect(limit.take('a', 0)).toBe(true);
		expect(limit.take('a', 10)).toBe(true);
		expect(limit.take('a', 20)).toBe(false);
		expect(limit.take('b', 20)).toBe(true);
		expect(limit.take('a', 1000)).toBe(true);
	});
});
