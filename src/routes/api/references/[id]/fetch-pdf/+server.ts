import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import { LibraryNotFoundError, resolveLibraryId } from '#lib/server/services/library.js';
import { ReferenceNotFoundError } from '#lib/server/services/attachments.js';
import { PdfFetchError, fetchReferencePdf } from '#lib/server/services/pdf-fetch.js';

export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let url: string | undefined;
	if (event.request.headers.get('content-type')?.includes('application/json')) {
		try {
			const body = (await event.request.json()) as { url?: unknown };
			if (body.url !== undefined && typeof body.url !== 'string') {
				return badRequest('url must be a string');
			}
			url = body.url;
		} catch {
			return badRequest('invalid JSON body');
		}
	}
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const row = await fetchReferencePdf(libraryId, event.params.id, url);
		return json(row, { status: 201 });
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof ReferenceNotFoundError) return notFound('reference');
		if (err instanceof PdfFetchError) {
			return json({ error: err.message }, { status: 422 });
		}
		throw err;
	}
};
