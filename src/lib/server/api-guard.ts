/**
 * Shared API route helpers: auth guard + error responses.
 *
 * Phase 2 guard: Better Auth session (populated in event.locals by
 * hooks.server.ts). Bearer API tokens for the browser/LO extensions arrive
 * with the extension phases (plan D4).
 */
import { json } from '@sveltejs/kit';
import type { User } from 'better-auth';

export function requireUser(user: User | null | undefined): user is User {
	return user != null;
}

export function unauthorized(): Response {
	return json({ error: 'unauthorized' }, { status: 401 });
}

export function badRequest(message: string): Response {
	return json({ error: message }, { status: 400 });
}

export function notFound(message = 'not found'): Response {
	return json({ error: message }, { status: 404 });
}

/** Postgres unique_violation (23505) — routes map it to 409. */
export function isUniqueViolation(err: unknown): boolean {
	return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';
}
