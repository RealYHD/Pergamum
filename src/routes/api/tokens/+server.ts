import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import { createToken, listTokens, type TokenMaxRole } from '#lib/server/services/tokens.js';
import { LibraryNotFoundError, resolveLibraryAccess } from '#lib/server/services/library.js';

const MAX_ROLES: readonly TokenMaxRole[] = ['owner', 'editor', 'viewer', 'full'];

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	const tokens = await listTokens(event.locals.user.id);
	return json({ tokens });
};

export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let parsed: unknown;
	try {
		parsed = await event.request.json();
	} catch {
		return badRequest('json body required');
	}
	const body = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<
		string,
		unknown
	>;
	const name = typeof body.name === 'string' ? body.name.trim() : '';
	if (!name || name.length > 100) return badRequest('name required (max 100 chars)');

	// Optional library pin: null/omitted = unrestricted (legacy) token.
	const rawLibraryId = body.libraryId;
	if (rawLibraryId !== undefined && rawLibraryId !== null && typeof rawLibraryId !== 'string') {
		return badRequest('libraryId must be a string');
	}
	const libraryId =
		typeof rawLibraryId === 'string' && rawLibraryId.trim() !== '' ? rawLibraryId : null;

	// Optional max role: defaults to 'full'; a library-less token may only be 'full'.
	const rawMaxRole = body.maxRole;
	if (rawMaxRole !== undefined && rawMaxRole !== null && typeof rawMaxRole !== 'string') {
		return badRequest('maxRole must be a string');
	}
	const maxRole = (typeof rawMaxRole === 'string' ? rawMaxRole : 'full') as TokenMaxRole;

	if (libraryId !== null) {
		try {
			await resolveLibraryAccess(event.locals.user, libraryId);
		} catch (err) {
			if (err instanceof LibraryNotFoundError) return notFound('library');
			throw err;
		}
		if (!MAX_ROLES.includes(maxRole)) {
			return badRequest("maxRole must be 'owner', 'editor', 'viewer' or 'full'");
		}
	} else if (maxRole !== 'full') {
		return badRequest('maxRole must be "full" when no libraryId is given');
	}

	const token = await createToken(event.locals.user.id, name, { libraryId, maxRole });
	return json({ ...token, name, libraryId, maxRole }, { status: 201 });
};
