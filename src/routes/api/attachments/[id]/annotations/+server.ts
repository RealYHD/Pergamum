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
	AttachmentNotFoundError,
	createAnnotation,
	listAnnotations,
	type AnnotationInput,
	type AnnotationRect
} from '#lib/server/services/annotations.js';

function parseRects(value: unknown): AnnotationRect[] | null {
	if (!Array.isArray(value) || value.length === 0) return null;
	for (const r of value as Record<string, unknown>[]) {
		if (
			typeof r?.x !== 'number' ||
			typeof r?.y !== 'number' ||
			typeof r?.w !== 'number' ||
			typeof r?.h !== 'number' ||
			!Object.values(r).every((v) => Number.isFinite(v) && (v as number) >= 0 && (v as number) <= 1)
		) {
			return null;
		}
	}
	return value as AnnotationRect[];
}

function parseInput(body: unknown): AnnotationInput | null {
	const b = body as Record<string, unknown>;
	if (typeof b?.page !== 'number' || !Number.isInteger(b.page) || b.page < 1) return null;
	if (b.type !== 'highlight' && b.type !== 'note') return null;
	const rects = parseRects(b.rects);
	if (!rects) return null;
	if (
		(b.excerpt !== undefined && typeof b.excerpt !== 'string') ||
		(b.comment !== undefined && typeof b.comment !== 'string') ||
		(b.color !== undefined && typeof b.color !== 'string')
	) {
		return null;
	}
	return {
		page: b.page,
		type: b.type,
		rects,
		excerpt: typeof b.excerpt === 'string' ? b.excerpt.slice(0, 10_000) : undefined,
		comment: typeof b.comment === 'string' ? b.comment.slice(0, 5_000) : undefined,
		color: typeof b.color === 'string' ? b.color.slice(0, 32) : undefined
	};
}

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	try {
		const libraryId = await resolveLibraryId(event.locals.user, null);
		return json(await listAnnotations(libraryId, event.params.id));
	} catch (err) {
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof AttachmentNotFoundError) return notFound('attachment');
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
	const input = parseInput(body);
	if (!input) return badRequest('invalid annotation');
	try {
		const access = await resolveLibraryAccess(event.locals.user, null);
		requireRole(access, 'editor', 'owner');
		return json(await createAnnotation(access.libraryId, event.params.id, input), {
			status: 201
		});
	} catch (err) {
		if (err instanceof ForbiddenError) return json({ error: 'forbidden' }, { status: 403 });
		if (err instanceof LibraryNotFoundError) return notFound('library');
		if (err instanceof AttachmentNotFoundError) return notFound('attachment');
		throw err;
	}
};
