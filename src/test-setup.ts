/**
 * Vitest setup (server project): load .env into process.env so service tests
 * reach the dev Postgres (host port 5433), and isolate the attachment store
 * from dev data.
 */
import path from 'node:path';
import { loadEnv } from 'vite';

const env = loadEnv('development', process.cwd(), '');
for (const [key, value] of Object.entries(env)) {
	if (process.env[key] === undefined) process.env[key] = value;
}

// storage.ts reads ATTACHMENT_DIR at module load; tests must set it first.
process.env.ATTACHMENT_DIR ??= path.resolve('data/test-attachments');
