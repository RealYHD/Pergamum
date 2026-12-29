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

export function tooLarge(message: string): Response {
	return json({ error: message }, { status: 413 });
}

export function typeNotAllowed(message: string): Response {
	return json({ error: message }, { status: 415 });
}

/**
 * Postgres unique_violation (23505) — routes map it to 409. Robust across
 * error shapes: raw driver errors, wrapped errors (cause chain), or the
 * duplicate-key message.
 */
export function isUniqueViolation(err: unknown): boolean {
	if (typeof err !== 'object' || err === null) return false;
	const code = (err as { code?: unknown }).code;
	const causeCode = (err as { cause?: { code?: unknown } }).cause?.code;
	if (code === '23505' || causeCode === '23505') return true;
	const message = (err as { message?: unknown }).message;
	return typeof message === 'string' && /duplicate key value/i.test(message);
}
