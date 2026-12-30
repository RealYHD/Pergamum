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
	CollectionNotFoundError,
	deleteCollection,
	getCollection,
	updateCollection
} from '#lib/server/services/collections.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const row = await getCollection(libraryId, event.params.id);
		if (!row) return notFound('collection');
		return json(row);
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};

export const PATCH: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		return badRequest('invalid JSON body');
	}
	if (typeof body !== 'object' || body === null) return badRequest('JSON object body required');
	try {
		const access = await resolveLibraryAccess(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		requireRole(access, 'editor', 'owner');
		const row = await updateCollection(access.libraryId, event.params.id, body);
		if (!row) return notFound('collection');
		return json(row);
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof CollectionNotFoundError) {
			return badRequest('parent collection not found in library');
		}
		if (isUniqueViolation(err)) {
			return json({ error: 'collection name already exists in this library' }, { status: 409 });
		}
		throw err;
	}
};

export const DELETE: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const access = await resolveLibraryAccess(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		requireRole(access, 'editor', 'owner');
		const ok = await deleteCollection(access.libraryId, event.params.id);
		if (!ok) return notFound('collection');
		return json({ deleted: true });
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};
