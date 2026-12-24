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
import { deleteTag, updateTag } from '#lib/server/services/tags.js';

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
		const row = await updateTag(libraryId, event.params.id, body);
		if (!row) return notFound('tag');
		return json(row);
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (isUniqueViolation(err)) {
			return json({ error: 'tag name already exists in this library' }, { status: 409 });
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
		const ok = await deleteTag(libraryId, event.params.id);
		if (!ok) return notFound('tag');
		return json({ deleted: true });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};
