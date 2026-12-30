import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser, unauthorized } from '#lib/server/api-guard.js';
import { listUserLibraries } from '#lib/server/services/library.js';

/**
 * GET /api/libraries — every library the caller is a member of
 * ({id, name, role}), oldest first. The invite-claim hook has already run
 * for this session, so a freshly invited user sees the new membership here.
 * 401 without a session.
 */
export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	return json({ libraries: await listUserLibraries(event.locals.user.id) });
};
