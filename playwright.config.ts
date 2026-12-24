import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './e2e',
	use: {
		baseURL: 'http://localhost:5173'
	},
	webServer: {
		command: 'npm run dev',
		url: 'http://localhost:5173/health',
		reuseExistingServer: true,
		timeout: 120000
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
	]
});
