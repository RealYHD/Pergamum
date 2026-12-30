import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './e2e',
	// list for console output; an HTML report is always written so CI can
	// upload playwright-report/ when a run fails.
	reporter: [['list'], ['html', { open: 'never' }]],
	use: {
		baseURL: 'http://localhost:5173'
	},
	webServer: {
		command: 'npm run dev',
		url: 'http://localhost:5173/health',
		reuseExistingServer: true,
		timeout: 120000,
		// Pin open sign-up for E2E even where OIDC is configured locally.
		env: { PERGAMUM_ALLOW_SIGNUP: 'true' }
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
	]
});
