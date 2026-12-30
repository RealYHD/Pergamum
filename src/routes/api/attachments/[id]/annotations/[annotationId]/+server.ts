import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, notFound, requireUser, unauthorized } from '#lib/server/api-guard.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	requireRole,
	resolveLibraryAccess
} from '#lib/server/services/library.js';
import {
	AnnotationNotFoundError,
	AttachmentNotFoundError,
	deleteAnnotation,
	updateAnnotation,
	type AnnotationPatch,
	type AnnotationRect
} from '#lib/server/services/annotations.js';

function parsePatch(body: unknown): AnnotationPatch | null {
	const b = body as Record<string, unknown>;
	if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
	const patch: AnnotationPatch = {};
	if (b.page !== undefined) {
		if (typeof b.page !== 'number' || !Number.isInteger(b.page) || b.page < 1) return null;
		patch.page = b.page;
	}
	if (b.type !== undefined) {
		if (b.type !== 'highlight' && b.type !== 'note') return null;
		patch.type = b.type;
	}
	if (b.rects !== undefined) {
		if (!Array.isArray(b.rects) || b.rects.length === 0) return null;
		for (const r of b.rects as Record<string, unknown>[]) {
			if (
				typeof r?.x !== 'number' ||
				typeof r?.y !== 'number' ||
				typeof r?.w !== 'number' ||
				typeof r?.h !== 'number' ||
				!Object.values(r).every(
					(v) => Number.isFinite(v) && (v as number) >= 0 && (v as number) <= 1
				)
			) {
				return null;
			}
		}
		patch.rects = b.rects as AnnotationRect[];
	}
	if (b.excerpt !== undefined) {
		if (typeof b.excerpt !== 'string') return null;
		patch.excerpt = b.excerpt.slice(0, 10_000);
	}
	if (b.comment !== undefined) {
		if (typeof b.comment !== 'string') return null;
		patch.comment = b.comment.slice(0, 5_000);
	}
	if (b.color !== undefined) {
		if (typeof b.color !== 'string') return null;
		patch.color = b.color.slice(0, 32);
	}
	return patch;
}

export const PATCH: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		return badRequest('invalid JSON body');
	}
	const patch = parsePatch(body);
	if (!patch) return badRequest('invalid annotation patch');
	try {
		const access = await resolveLibraryAccess(event.locals.user, null);
		requireRole(access, 'editor', 'owner');
		return json(
			await updateAnnotation(access.libraryId, event.params.id, event.params.annotationId, patch)
		);
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof AttachmentNotFoundError) return notFound('attachment');
		if (err instanceof AnnotationNotFoundError) return notFound('annotation');
		throw err;
	}
};

export const DELETE: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const access = await resolveLibraryAccess(event.locals.user, null);
		requireRole(access, 'editor', 'owner');
		const deleted = await deleteAnnotation(
			access.libraryId,
			event.params.id,
			event.params.annotationId
		);
		if (!deleted) return notFound('annotation');
		return new Response(null, { status: 204 });
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof AttachmentNotFoundError) return notFound('attachment');
		if (err instanceof AnnotationNotFoundError) return notFound('annotation');
		throw err;
	}
};
