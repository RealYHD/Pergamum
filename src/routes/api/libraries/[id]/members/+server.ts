import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	resolveLibraryAccess
} from '#lib/server/services/library.js';
import { listMembers } from '#lib/server/services/members.js';

function forbidden(): Response {
	return json({ error: 'forbidden' }, { status: 403 });
}

/**
 * GET /api/libraries/[id]/members — any member (owner/editor/viewer) may list
 * the library's members with their roles.
 */
export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const access = await resolveLibraryAccess(event.locals.user, event.params.id);
		return json({ members: await listMembers(access.libraryId) });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof ForbiddenError) return forbidden();
		throw err;
	}
};
