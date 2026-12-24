import type { RequestHandler } from './$types';
import { notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import { revokeToken } from '#lib/server/services/tokens.js';

export const DELETE: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	const revoked = await revokeToken(event.locals.user.id, event.params.id);
	if (!revoked) return notFound('token');
	return new Response(null, { status: 204 });
};
