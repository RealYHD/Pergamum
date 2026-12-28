import { betterAuth } from 'better-auth';
import { genericOAuth } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { getRequestEvent } from '$app/server';
import { db } from '#lib/server/db.js';
import * as schema from '#lib/server/db/schema.js';

// OIDC (Keycloak at auth.realyhd.me). Enabled only when all three env vars
// are present; the Keycloak client must register redirect URI
// <PERGAMUM_BASE_URL>/api/auth/callback/keycloak.
const oidcIssuer = process.env.OIDC_ISSUER;
const oidcClientId = process.env.OIDC_CLIENT_ID;
const oidcClientSecret = process.env.OIDC_CLIENT_SECRET;
const oidcConfigured = Boolean(oidcIssuer && oidcClientId && oidcClientSecret);

// Security audit 2026-12-28: never boot production with the dev-fallback
// secret, and close email/password sign-in once OIDC is the production path.
if (process.env.NODE_ENV === 'production' && !process.env.BETTER_AUTH_SECRET) {
	throw new Error('BETTER_AUTH_SECRET must be set in production (refusing dev fallback)');
}

export const auth = betterAuth({
	baseURL: process.env.PERGAMUM_BASE_URL ?? 'http://localhost:5173',
	secret: process.env.BETTER_AUTH_SECRET ?? 'insecure-dev-secret-change-me',
	database: drizzleAdapter(db, { provider: 'pg', schema }),
	// Dev fallback sign-in; OIDC is the production path (single-user for now).
	// With OIDC configured the password path is closed entirely (no open sign-up).
	emailAndPassword: { enabled: !oidcConfigured },
	plugins: [
		...(oidcIssuer && oidcClientId && oidcClientSecret
			? [
					genericOAuth({
						config: [
							{
								providerId: 'keycloak',
								clientId: oidcClientId,
								clientSecret: oidcClientSecret,
								discoveryUrl: `${oidcIssuer}/.well-known/openid-configuration`,
								scopes: ['openid', 'email', 'profile']
							}
						]
					})
				]
			: []),
		// NOTE: must stay the last plugin.
		sveltekitCookies(getRequestEvent)
	]
});
