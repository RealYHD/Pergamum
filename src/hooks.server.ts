import { building } from '$app/env';
import { eq } from 'drizzle-orm';
import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { auth } from '#lib/auth.js';
import { isSignupClosed } from '#lib/auth.js';
import { db } from '#lib/server/db.js';
import { user } from '#lib/server/db/schema.js';
import { claimInvitesForUser } from '#lib/server/services/invites.js';
import { verifyToken } from '#lib/server/services/tokens.js';

/**
 * Extension origins are reflected on /api/* only. Those requests carry a
 * bearer PAT (never cookies), so reflecting their origin cannot leak an
 * authenticated session. PERGAMUM_EXTENSION_ORIGINS adds extra origins.
 */
const EXTENSION_ORIGIN = /^(chrome|moz|firefox)-extension:\/\//;

function extensionOriginAllowed(origin: string | null): boolean {
	if (origin === null) return false;
	if (EXTENSION_ORIGIN.test(origin)) return true;
	const extra = (process.env.PERGAMUM_EXTENSION_ORIGINS ?? '')
		.split(',')
		.map((entry) => entry.trim())
		.filter(Boolean);
	return extra.includes(origin);
}

function corsHeaders(origin: string | null): Headers {
	const headers = new Headers();
	if (origin !== null) {
		headers.set('Access-Control-Allow-Origin', origin);
		headers.set('Vary', 'Origin');
		headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
		headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
	}
	return headers;
}

export const handle: Handle = async ({ event, resolve }) => {
	const isApi = event.url.pathname.startsWith('/api/');
	const origin = event.request.headers.get('origin');
	const corsOrigin = isApi && extensionOriginAllowed(origin) ? origin : null;

	// Sign-up edge gate: public registration is closed once OIDC is the
	// production path (isSignupClosed); password sign-IN stays open.
	if (event.url.pathname.startsWith('/api/auth/sign-up') && isSignupClosed()) {
		return new Response(
			JSON.stringify({ message: 'Sign-up is disabled on this instance', code: 'SIGNUP_DISABLED' }),
			{
				status: 403,
				headers: { 'content-type': 'application/json' }
			}
		);
	}

	if (event.request.method === 'OPTIONS' && isApi) {
		return new Response(null, { status: 204, headers: corsHeaders(corsOrigin) });
	}

	// Populate event.locals with the current identity for server code:
	// the Better Auth session cookie first, then a bearer PAT (pgt_…) for
	// the browser/LO extensions.
	const session = await auth.api.getSession({ headers: event.request.headers });
	if (session) {
		event.locals.session = session.session;
		event.locals.user = session.user;
	} else {
		const header = event.request.headers.get('authorization');
		if (header?.startsWith('Bearer pgt_')) {
			const verified = await verifyToken(header.slice('Bearer '.length));
			if (verified) {
				const [tokenUser] = await db.select().from(user).where(eq(user.id, verified.userId));
				if (tokenUser) event.locals.user = tokenUser;
			}
		}
	}

	// Claim any pending library invites addressed to this user (Phase 2).
	// Must never break a request: any failure (DB down, bad row) is swallowed.
	if (event.locals.user) {
		try {
			await claimInvitesForUser(event.locals.user.id, event.locals.user.email);
		} catch {
			// claiming is best-effort; the request proceeds unclaimed
		}
	}

	const response = await svelteKitHandler({ event, resolve, auth, building });
	for (const [key, value] of corsHeaders(corsOrigin)) response.headers.set(key, value);
	return response;
};
