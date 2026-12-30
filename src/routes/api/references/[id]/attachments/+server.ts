import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	badRequest,
	notFound,
	requireUser,
	tooLarge,
	typeNotAllowed,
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
	AttachmentTooLargeError,
	AttachmentTypeNotAllowedError,
	ReferenceNotFoundError,
	listAttachments,
	uploadAttachment
} from '#lib/server/services/attachments.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const libraryId = await resolveLibraryId(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		const rows = await listAttachments(libraryId, event.params.id);
		return json({
			attachments: rows.map((row) => ({ ...row.attachment, size: row.attachment.sizeBytes }))
		});
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		throw err;
	}
};

export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	// Two shapes: multipart (same-origin web UI) and JSON base64 (extension:
	// SvelteKit's CSRF guard forbids cross-site multipart POSTs).
	let filename: string;
	let mimeType: string | null;
	let data: Uint8Array;
	const ctype = event.request.headers.get('content-type') ?? '';
	if (ctype.includes('application/json')) {
		const body = (await event.request.json()) as {
			filename?: string;
			mimeType?: string | null;
			dataBase64?: string;
		};
		filename = body.filename ?? '';
		mimeType = body.mimeType ?? null;
		if (!filename || !body.dataBase64) return badRequest('filename and dataBase64 required');
		data = new Uint8Array(Buffer.from(body.dataBase64, 'base64'));
	} else {
		let form: FormData;
		try {
			form = await event.request.formData();
		} catch {
			return badRequest('multipart form data required');
		}
		const file = form.get('file');
		if (!(file instanceof File)) return badRequest('file field required');
		filename = file.name;
		mimeType = file.type || null;
		data = new Uint8Array(await file.arrayBuffer());
	}
	try {
		const access = await resolveLibraryAccess(
			event.locals.user,
			event.url.searchParams.get('libraryId')
		);
		requireRole(access, 'editor', 'owner');
		const row = await uploadAttachment(access.libraryId, event.params.id, {
			filename,
			mimeType,
			data
		});
		return json(row, { status: 201 });
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof ReferenceNotFoundError) return notFound('reference');
		if (err instanceof AttachmentTooLargeError) return tooLarge(err.message);
		if (err instanceof AttachmentTypeNotAllowedError) return typeNotAllowed(err.message);
		throw err;
	}
};
