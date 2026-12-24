/**
 * Drizzle schema index for Pergamum.
 *
 * - auth-schema.ts: Better Auth core tables (user, session, account,
 *   verification) — regenerate with `./node_modules/.bin/better-auth generate -y`.
 * - App tables (references, collections, tags, attachments, changelog)
 *   land in Phase 2 (app-schema.ts, re-exported here).
 */
export * from './auth-schema.js';
