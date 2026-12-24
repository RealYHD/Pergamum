import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { resolveLibraryId } from '#lib/server/services/library.js';
import { getAttachmentForDownload } from '#lib/server/services/attachments.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const libraryId = await resolveLibraryId(event.locals.user, null);
	const attachment = await getAttachmentForDownload(event.params.attachmentId, libraryId);
	if (!attachment) redirect(302, '/library');
	// Metadata only; the bytes stream from /api/attachments/<id>.
	return {
		attachment: {
			id: attachment.id,
			filename: attachment.filename,
			mimeType: attachment.mimeType
		}
	};
};
