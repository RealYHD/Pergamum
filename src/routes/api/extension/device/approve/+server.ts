import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { approveDeviceChallenge } from '#lib/server/services/extension-device.js';
import { requireUser, unauthorized, badRequest } from '#lib/server/api-guard.js';

/**
 * Signed-in web tab approves a challenge. Same-origin only (the extension
 * never calls this): a foreign Origin header means a cross-site attempt to
 * mint a PAT under the victim's session — reject it.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!requireUser(locals.user)) return unauthorized();
	const origin = request.headers.get('origin');
	if (origin !== null && new URL(origin).origin !== new URL(request.url).origin) {
		return json({ error: 'cross-origin approve refused' }, { status: 403 });
	}
	const body = (await request.json()) as { code?: string };
	if (!body.code) return badRequest('missing code');
	const approved = await approveDeviceChallenge(body.code, locals.user.id);
	if (!approved) return json({ error: 'unknown, expired or spent challenge' }, { status: 404 });
	return json({ ok: true });
};
