import { defineConfig } from '@playwright/test';

/** The public demo's settings, tested by e2e/demo.e2e.ts against the same build. */
const DEMO_URL = 'http://localhost:4174';

export default defineConfig({
	testMatch: '**/*.e2e.{ts,js}',
	// Flows share one test database and read a shared email outbox.
	workers: 1,
	// On CI, a test that fails once runs again with a trace, so an intermittent failure doesn't
	// block a pull request, and the report marks it flaky with a trace to debug it from.
	retries: process.env.CI ? 1 : 0,
	use: { baseURL: 'http://localhost:4173', trace: 'on-first-retry' },
	// Playwright starts these in order, so the demo server reuses the first server's build.
	webServer: [
		{
			command:
				'npm run build -- --mode test && npm run preview -- --mode test --port 4173 --strictPort',
			port: 4173,
			reuseExistingServer: false,
			env: { RATE_LIMIT_DISABLED: 'true' }
		},
		{
			// Vite refuses a second preview of the same project unless told this one is on purpose.
			command: 'npm run preview -- --mode test --port 4174 --strictPort --bypass-lock',
			port: 4174,
			reuseExistingServer: false,
			env: { RATE_LIMIT_DISABLED: 'true', DEMO_MODE: 'true', ORIGIN: DEMO_URL }
		}
	]
});
