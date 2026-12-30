import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	requireRole,
	resolveLibraryAccess
} from '#lib/server/services/library.js';
import { LastOwnerError, removeMember, setMemberRole } from '#lib/server/services/members.js';

function forbidden(): Response {
	return json({ error: 'forbidden' }, { status: 403 });
}

/** PATCH /api/libraries/[id]/members/[userId] — owner-only role change (editor|viewer). */
export const PATCH: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		return badRequest('invalid JSON body');
	}
	try {
		const access = await resolveLibraryAccess(event.locals.user, event.params.id);
		requireRole(access, 'owner');
		const fields = typeof body === 'object' && body !== null ? (body as { role?: unknown }) : {};
		const role = fields.role;
		if (role !== 'editor' && role !== 'viewer') {
			return badRequest('role must be editor or viewer');
		}
		const updated = await setMemberRole(access.libraryId, event.params.userId, role);
		if (!updated) return notFound('member');
		return json({ ok: true });
	} catch (err) {
		if (err instanceof LastOwnerError) return json({ error: err.message }, { status: 409 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof ForbiddenError) return forbidden();
		throw err;
	}
};

/** DELETE /api/libraries/[id]/members/[userId] — owner-only removal (204). */
export const DELETE: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const access = await resolveLibraryAccess(event.locals.user, event.params.id);
		requireRole(access, 'owner');
		const removed = await removeMember(access.libraryId, event.params.userId);
		if (!removed) return notFound('member');
		return new Response(null, { status: 204 });
	} catch (err) {
		if (err instanceof LastOwnerError) return json({ error: err.message }, { status: 409 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof ForbiddenError) return forbidden();
		throw err;
	}
};
