import type { RequestHandler } from './$types';
import { notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import { LibraryNotFoundError, resolveLibraryId } from '#lib/server/services/library.js';
import { exportText, parseFormat } from '#lib/server/services/interchange.js';

/**
 * GET /api/export?format=bibtex|ris — the library as interchange text.
 */
export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	const format = parseFormat(event.url.searchParams.get('format')) ?? 'bibtex';
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const text = await exportText(libraryId, format);
		const filename = format === 'bibtex' ? 'pergamum-export.bib' : 'pergamum-export.ris';
		const contentType =
			format === 'bibtex'
				? 'text/x-bibtex; charset=utf-8'
				: 'application/x-research-info-systems; charset=utf-8';
		return new Response(text, {
			headers: {
				'Content-Type': contentType,
				'Content-Disposition': `attachment; filename="${filename}"`
			}
		});
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};
