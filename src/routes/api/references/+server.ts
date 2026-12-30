import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	badRequest,
	isUniqueViolation,
	notFound,
	requireUser,
	unauthorized
} from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	requireRole,
	resolveLibraryAccess,
	resolveLibraryId
} from '#lib/server/services/library.js';
import {
	TagNotInLibraryError,
	createReference,
	listReferences,
	type ReferenceInput
} from '#lib/server/services/references.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const sp = event.url.searchParams;
		const libraryId = await resolveLibraryId(event.locals.user, sp.get('libraryId'));
		const tagIds = sp.get('tagIds')?.split(',').filter(Boolean);
		const limit = sp.get('limit') !== null ? Number(sp.get('limit')) : undefined;
		const offset = sp.get('offset') !== null ? Number(sp.get('offset')) : undefined;
		const { rows, count } = await listReferences(libraryId, {
			search: sp.get('search') ?? undefined,
			tagIds: tagIds && tagIds.length > 0 ? tagIds : undefined,
			collectionId: sp.get('collectionId') ?? undefined,
			limit: limit !== undefined && Number.isFinite(limit) ? limit : undefined,
			offset: offset !== undefined && Number.isFinite(offset) ? offset : undefined
		});
		return json({ references: rows, count });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};

export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		return badRequest('invalid JSON body');
	}
	const citationKey =
		typeof body === 'object' && body !== null
			? (body as { citationKey?: unknown }).citationKey
			: undefined;
	if (typeof citationKey !== 'string' || citationKey.trim() === '') {
		return badRequest('citationKey is required');
	}
	try {
		const access = await resolveLibraryAccess(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		requireRole(access, 'editor', 'owner');
		const row = await createReference(access.libraryId, body as ReferenceInput);
		return json(row, { status: 201 });
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof TagNotInLibraryError) return badRequest(err.message);
		if (isUniqueViolation(err)) {
			return json({ error: 'citation key already exists in this library' }, { status: 409 });
		}
		throw err;
	}
};
