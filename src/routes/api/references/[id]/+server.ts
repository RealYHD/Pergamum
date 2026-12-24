import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	badRequest,
	isUniqueViolation,
	notFound,
	requireUser,
	unauthorized
} from '#lib/server/api-guard.js';
import { LibraryNotFoundError, resolveLibraryId } from '#lib/server/services/library.js';
import {
	TagNotInLibraryError,
	deleteReference,
	getReference,
	updateReference
} from '#lib/server/services/references.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const row = await getReference(libraryId, event.params.id);
		if (!row) return notFound('reference');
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
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const row = await updateReference(libraryId, event.params.id, body);
		if (!row) return notFound('reference');
		return json(row);
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof TagNotInLibraryError) return badRequest(err.message);
		if (isUniqueViolation(err)) {
			return json({ error: 'citation key already exists in this library' }, { status: 409 });
		}
		throw err;
	}
};

export const DELETE: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const ok = await deleteReference(libraryId, event.params.id);
		if (!ok) return notFound('reference');
		return json({ deleted: true });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};
