/**
 * PDF annotation service: server-side source of truth for highlights and
 * notes on an attachment. The PDF bytes are never modified. Every mutation
 * writes a change_log row (entityType 'annotation') for delta sync.
 */
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db.js';
import { annotation, attachment, reference } from '../db/schema.js';
import { recordChange } from '../db/changelog.js';
import { ReferenceNotFoundError } from './attachments.js';

export type AnnotationRect = { x: number; y: number; w: number; h: number };

export interface AnnotationInput {
	page: number;
	type: 'highlight' | 'note';
	rects: AnnotationRect[];
	excerpt?: string;
	comment?: string;
	color?: string;
}

export interface AnnotationPatch {
	page?: number;
	type?: 'highlight' | 'note';
	rects?: AnnotationRect[];
	excerpt?: string;
	comment?: string;
	color?: string;
}

export class AnnotationNotFoundError extends Error {
	constructor() {
		super('annotation not found in library');
		this.name = 'AnnotationNotFoundError';
	}
}

export class AttachmentNotFoundError extends Error {
	constructor() {
		super('attachment not found in library');
		this.name = 'AttachmentNotFoundError';
	}
}

async function resolveAttachment(libraryId: string, attachmentId: string) {
	const [row] = await db
		.select({ id: attachment.id })
		.from(attachment)
		.innerJoin(reference, eq(attachment.referenceId, reference.id))
		.where(and(eq(attachment.id, attachmentId), eq(reference.libraryId, libraryId)));
	if (!row) throw new AttachmentNotFoundError();
	return row;
}

async function resolveAnnotation(libraryId: string, attachmentId: string, annotationId: string) {
	const [row] = await db
		.select({ id: annotation.id })
		.from(annotation)
		.innerJoin(attachment, eq(annotation.attachmentId, attachment.id))
		.innerJoin(reference, eq(attachment.referenceId, reference.id))
		.where(
			and(
				eq(annotation.id, annotationId),
				eq(annotation.attachmentId, attachmentId),
				eq(reference.libraryId, libraryId)
			)
		);
	if (!row) throw new AnnotationNotFoundError();
	return row;
}

export async function listAnnotations(libraryId: string, attachmentId: string) {
	await resolveAttachment(libraryId, attachmentId);
	return db
		.select()
		.from(annotation)
		.where(eq(annotation.attachmentId, attachmentId))
		.orderBy(asc(annotation.page), asc(annotation.createdAt));
}

export async function createAnnotation(
	libraryId: string,
	attachmentId: string,
	input: AnnotationInput
) {
	await resolveAttachment(libraryId, attachmentId);
	const [row] = await db
		.insert(annotation)
		.values({
			attachmentId,
			page: input.page,
			type: input.type,
			rects: input.rects,
			excerpt: input.excerpt ?? '',
			comment: input.comment ?? '',
			color: input.color ?? '#facc15'
		})
		.returning();
	if (!row) throw new Error('annotation insert returned no row');
	await recordChange(db, {
		libraryId,
		entityType: 'annotation',
		entityId: row.id,
		op: 'create',
		payload: row
	});
	return row;
}

export async function updateAnnotation(
	libraryId: string,
	attachmentId: string,
	annotationId: string,
	patch: AnnotationPatch
) {
	await resolveAnnotation(libraryId, attachmentId, annotationId);
	const [row] = await db
		.update(annotation)
		.set(patch)
		.where(eq(annotation.id, annotationId))
		.returning();
	if (!row) throw new AnnotationNotFoundError();
	await recordChange(db, {
		libraryId,
		entityType: 'annotation',
		entityId: row.id,
		op: 'update',
		payload: row
	});
	return row;
}

export async function deleteAnnotation(
	libraryId: string,
	attachmentId: string,
	annotationId: string
): Promise<boolean> {
	await resolveAnnotation(libraryId, attachmentId, annotationId);
	const deleted = await db
		.delete(annotation)
		.where(eq(annotation.id, annotationId))
		.returning({ id: annotation.id });
	if (deleted.length === 0) return false;
	await recordChange(db, {
		libraryId,
		entityType: 'annotation',
		entityId: annotationId,
		op: 'delete',
		payload: null
	});
	return true;
}

export { ReferenceNotFoundError };
