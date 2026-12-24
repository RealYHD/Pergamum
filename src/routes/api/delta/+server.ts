import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import { LibraryNotFoundError, resolveLibraryId } from '#lib/server/services/library.js';
import { currentVersion, getChanges } from '#lib/server/services/delta.js';

/**
 * Delta endpoint (plan D7): every change with id > ?since, in version order.
 * Omit `since` for the full history (capped at 500 rows).
 */
export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const sp = event.url.searchParams;
		const libraryId = await resolveLibraryId(event.locals.user, sp.get('libraryId'));
		const sinceRaw = sp.get('since');
		const since = sinceRaw === null ? 0 : Number(sinceRaw);
		if (!Number.isInteger(since) || since < 0) {
			return badRequest('since must be a non-negative integer');
		}
		const changes = await getChanges(libraryId, since);
		const version = await currentVersion(libraryId);
		return json({ changes, version });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};
