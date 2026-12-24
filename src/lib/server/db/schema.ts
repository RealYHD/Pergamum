/**
 * Drizzle schema index for Pergamum.
 *
 * - auth-schema.ts: Better Auth core tables (user, session, account,
 *   verification) — regenerate with `./node_modules/.bin/better-auth generate -y`.
 * - app-schema.ts: Pergamum app tables (library, reference, collection, tag,
 *   attachment, change_log) — Phase 2.
 */
export * from './auth-schema.js';
export * from './app-schema.js';
