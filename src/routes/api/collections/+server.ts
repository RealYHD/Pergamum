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
	createCollection,
	listCollections
} from '#lib/server/services/collections.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const rows = await listCollections(libraryId);
		return json({ collections: rows });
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
	const name =
		typeof body === 'object' && body !== null ? (body as { name?: unknown }).name : undefined;
	if (typeof name !== 'string' || name.trim() === '') return badRequest('name is required');
	try {
		const access = await resolveLibraryAccess(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		requireRole(access, 'editor', 'owner');
		const row = await createCollection(
			access.libraryId,
			body as {
				name: string;
				parentId?: string | null;
				position?: number;
			}
		);
		return json(row, { status: 201 });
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
