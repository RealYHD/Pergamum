import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	requireRole,
	resolveLibraryAccess,
	resolveLibraryId
} from '#lib/server/services/library.js';
import {
	CollectionNotFoundError,
	addReferenceToCollection,
	listCollectionReferences,
	removeReferenceFromCollection
} from '#lib/server/services/collections.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const rows = await listCollectionReferences(libraryId, event.params.id);
		return json({ references: rows.map((row) => row.reference) });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof CollectionNotFoundError) return notFound('collection');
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
	const referenceId =
		typeof body === 'object' && body !== null
			? (body as { referenceId?: unknown }).referenceId
			: undefined;
	if (typeof referenceId !== 'string' || referenceId === '') {
		return badRequest('referenceId is required');
	}
	try {
		const access = await resolveLibraryAccess(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		requireRole(access, 'editor', 'owner');
		const added = await addReferenceToCollection(access.libraryId, event.params.id, referenceId);
		return json({ added });
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof CollectionNotFoundError) return notFound('collection');
		return badRequest(err instanceof Error ? err.message : 'invalid request');
	}
};

export const DELETE: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	const referenceId = event.url.searchParams.get('referenceId');
	if (!referenceId) return badRequest('referenceId query param is required');
	try {
		const access = await resolveLibraryAccess(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		requireRole(access, 'editor', 'owner');
		const removed = await removeReferenceFromCollection(
			access.libraryId,
			event.params.id,
			referenceId
		);
		if (!removed) return notFound('collection membership');
		return json({ removed: true });
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof CollectionNotFoundError) return notFound('collection');
		throw err;
	}
};
