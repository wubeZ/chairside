import { defineConfig } from '@playwright/test';

export default defineConfig({
	testMatch: '**/*.e2e.{ts,js}',
	// Flows share one test database and read a shared email outbox.
	workers: 1,
	webServer: {
		command:
			'npm run build -- --mode test && npm run preview -- --mode test --port 4173 --strictPort',
		port: 4173,
		reuseExistingServer: false,
		env: { RATE_LIMIT_DISABLED: 'true' }
	}
});
