import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	requireRole,
	resolveLibraryAccess
} from '#lib/server/services/library.js';
import { importText, parseFormat } from '#lib/server/services/interchange.js';

/**
 * POST /api/import?format=bibtex|ris — raw interchange text as the body.
 * Returns { imported, skipped[] }; citation-key collisions are reported,
 * never fatal.
 */
export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	const format = parseFormat(event.url.searchParams.get('format'));
	if (!format) return badRequest('format query parameter must be "bibtex" or "ris"');
	const text = await event.request.text();
	if (text.trim() === '') return badRequest('empty import body');
	try {
		const access = await resolveLibraryAccess(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		requireRole(access, 'editor', 'owner');
		return json(await importText(access.libraryId, format, text));
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};
