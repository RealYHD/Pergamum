import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	requireRole,
	resolveLibraryAccess
} from '#lib/server/services/library.js';
import { createInvite, listInvites } from '#lib/server/services/invites.js';

function forbidden(): Response {
	return json({ error: 'forbidden' }, { status: 403 });
}

/**
 * POST /api/libraries/[id]/invites — owner-only: create an invite, returning
 * the row plus the plaintext token (shown once). GET lists pending invites.
 * Both are gated on the caller's membership role in [id]'s library.
 */
export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		return badRequest('invalid JSON body');
	}
	const fields =
		typeof body === 'object' && body !== null ? (body as { email?: unknown; role?: unknown }) : {};
	try {
		const access = await resolveLibraryAccess(event.locals.user, event.params.id);
		requireRole(access, 'owner');
		const email = fields.email;
		const role = fields.role;
		if (typeof email !== 'string' || !email.includes('@')) {
			return badRequest('email is required');
		}
		if (role !== undefined && role !== 'editor' && role !== 'viewer') {
			return badRequest('role must be editor or viewer');
		}
		const { invite, token } = await createInvite(access.libraryId, event.locals.user.id, {
			email,
			role
		});
		return json({ invite, token }, { status: 201 });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof ForbiddenError) return forbidden();
		throw err;
	}
};

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const access = await resolveLibraryAccess(event.locals.user, event.params.id);
		requireRole(access, 'owner');
		return json({ invites: await listInvites(access.libraryId) });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof ForbiddenError) return forbidden();
		throw err;
	}
};
