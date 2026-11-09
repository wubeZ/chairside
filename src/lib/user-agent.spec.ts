import { describe, expect, it } from 'vitest';
import { describeDevice } from './user-agent';

describe('describeDevice', () => {
	it.each([
		[
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
			{ browser: 'Chrome', system: 'Mac' }
		],
		[
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
			{ browser: 'Edge', system: 'Windows' }
		],
		[
			'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
			{ browser: 'Safari', system: 'iPad' }
		],
		[
			'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
			{ browser: 'Chrome', system: 'Android' }
		],
		[
			'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0',
			{ browser: 'Firefox', system: 'Linux' }
		]
	])('describes %s', (userAgent, expected) => {
		expect(describeDevice(userAgent)).toEqual(expected);
	});

	it('returns null when it can’t tell', () => {
		expect(describeDevice('')).toBeNull();
		expect(describeDevice(null)).toBeNull();
		expect(describeDevice('curl/8.4.0')).toBeNull();
	});
});
