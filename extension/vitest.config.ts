import { defineConfig } from 'vitest/config';

// Standalone config: without it vitest walks up to the SvelteKit root
// vite.config.ts and crashes in the kit runner.
export default defineConfig({
	test: {
		include: ['test/**/*.test.ts'],
		environment: 'node'
	}
});