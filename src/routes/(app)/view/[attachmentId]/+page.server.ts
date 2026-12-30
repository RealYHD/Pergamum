import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { LibraryNotFoundError, resolveLibraryAccess } from '#lib/server/services/library.js';
import { getAttachmentForDownload } from '#lib/server/services/attachments.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const { libraryId, role } = await resolveLibraryAccess(
		event.locals.user,
		event.url.searchParams.get('libraryId')
	).catch((error: unknown): never => {
		if (error instanceof LibraryNotFoundError) redirect(302, '/library');
		throw error;
	});
	const attachment = await getAttachmentForDownload(event.params.attachmentId, libraryId);
	if (!attachment) redirect(302, '/library');
	// Metadata only; the bytes stream from /api/attachments/<id>.
	return {
		role,
		attachment: {
			id: attachment.id,
			filename: attachment.filename,
			mimeType: attachment.mimeType
		}
	};
};
