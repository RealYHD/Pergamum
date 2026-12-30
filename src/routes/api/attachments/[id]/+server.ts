import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	requireRole,
	resolveLibraryAccess,
	resolveLibraryId
} from '#lib/server/services/library.js';
import { deleteAttachment, getAttachmentForDownload } from '#lib/server/services/attachments.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const result = await getAttachmentForDownload(event.params.id, libraryId);
		if (!result) return notFound('attachment');
		const { data, filename, mimeType } = result;
		return new Response(data, {
			headers: {
				'Content-Type': mimeType ?? 'application/octet-stream',
				// Inline by default so the browser's native viewer opens the
				// file; ?download=1 forces a save (Download buttons use it).
				'Content-Disposition':
					event.url.searchParams.get('download') === '1'
						? `attachment; filename="${filename.replace(/"/g, '')}"`
						: `inline; filename="${filename.replace(/"/g, '')}"`
			}
		});
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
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
		const ok = await deleteAttachment(access.libraryId, event.params.id);
		if (!ok) return notFound('attachment');
		return json({ deleted: true });
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};
