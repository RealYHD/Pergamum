import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	requireRole,
	resolveLibraryAccess
} from '#lib/server/services/library.js';
import { revokeInvite } from '#lib/server/services/invites.js';

/** DELETE /api/libraries/[id]/invites/[inviteId] — owner-only revoke. */
export const DELETE: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const access = await resolveLibraryAccess(event.locals.user, event.params.id);
		requireRole(access, 'owner');
		const revoked = await revokeInvite(access.libraryId, event.params.inviteId);
		if (!revoked) return notFound('invite');
		return new Response(null, { status: 204 });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		throw err;
	}
};
