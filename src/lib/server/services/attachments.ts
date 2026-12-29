/**
 * Attachment service — upload with sha256 content-hash dedupe (blobs keyed
 * by hash in the storage abstraction; attachment rows may share a blob),
 * download, delete. Plan D6: local filesystem for dev behind getStorage().
 */
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db.js';
import { attachment, reference } from '../db/schema.js';
import { getStorage, sha256Hex, storageKeyFor } from '../storage.js';
import { recordChange } from '../db/changelog.js';

export class ReferenceNotFoundError extends Error {
	constructor() {
		super('reference not found in library');
		this.name = 'ReferenceNotFoundError';
	}
}

/** Default upload cap (50 MB) — matches the PDF fetch paths. Override via ATTACHMENT_MAX_BYTES. */
export const DEFAULT_ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;

/**
 * Attachment limits, read from the environment on every upload so the
 * instance can be reconfigured without a code change:
 * - ATTACHMENT_MAX_BYTES: positive integer (bytes); unset/invalid falls
 *   back to DEFAULT_ATTACHMENT_MAX_BYTES.
 * - ATTACHMENT_ALLOWED_MIME_TYPES: comma-separated allowlist (matched
 *   case-insensitively); unset/empty means any type is allowed.
 */
export function attachmentLimits(): { maxBytes: number; allowedMimeTypes: string[] | null } {
	const rawMax = Number(process.env.ATTACHMENT_MAX_BYTES);
	const maxBytes = Number.isInteger(rawMax) && rawMax > 0 ? rawMax : DEFAULT_ATTACHMENT_MAX_BYTES;
	const allowed = (process.env.ATTACHMENT_ALLOWED_MIME_TYPES ?? '')
		.split(',')
		.map((t) => t.trim().toLowerCase())
		.filter(Boolean);
	return { maxBytes, allowedMimeTypes: allowed.length > 0 ? allowed : null };
}

export class AttachmentTooLargeError extends Error {
	constructor(maxBytes: number) {
		super(`attachment exceeds the ${maxBytes} byte limit`);
		this.name = 'AttachmentTooLargeError';
	}
}

export class AttachmentTypeNotAllowedError extends Error {
	constructor(mimeType: string | null, allowedMimeTypes: string[]) {
		super(
			`attachment type ${mimeType ?? '(unknown)'} is not allowed; allowed types: ${allowedMimeTypes.join(', ')}`
		);
		this.name = 'AttachmentTypeNotAllowedError';
	}
}

export interface UploadInput {
	filename: string;
	mimeType?: string | null;
	data: Uint8Array;
}

export async function uploadAttachment(libraryId: string, referenceId: string, file: UploadInput) {
	const [ref] = await db
		.select({ id: reference.id })
		.from(reference)
		.where(and(eq(reference.id, referenceId), eq(reference.libraryId, libraryId)));
	if (!ref) throw new ReferenceNotFoundError();

	const { maxBytes, allowedMimeTypes } = attachmentLimits();
	if (file.data.byteLength > maxBytes) throw new AttachmentTooLargeError(maxBytes);
	if (
		allowedMimeTypes &&
		(!file.mimeType || !allowedMimeTypes.includes(file.mimeType.toLowerCase()))
	) {
		throw new AttachmentTypeNotAllowedError(file.mimeType ?? null, allowedMimeTypes);
	}

	const hash = sha256Hex(file.data);
	const key = storageKeyFor(hash);
	const storage = getStorage();
	// Dedupe: identical content collapses onto one blob (keyed by hash).
	if (!(await storage.exists(key))) await storage.put(key, file.data);

	const [row] = await db
		.insert(attachment)
		.values({
			referenceId,
			filename: file.filename,
			mimeType: file.mimeType ?? null,
			sizeBytes: file.data.byteLength,
			contentHash: hash,
			storageKey: key
		})
		.returning();
	if (!row) throw new Error('attachment insert returned no row');
	await recordChange(db, {
		libraryId,
		entityType: 'attachment',
		entityId: row.id,
		op: 'create',
		payload: row
	});
	return row;
}

export async function listAttachments(libraryId: string, referenceId?: string) {
	const conditions = [eq(reference.libraryId, libraryId)];
	if (referenceId) conditions.push(eq(attachment.referenceId, referenceId));
	return db
		.select({ attachment })
		.from(attachment)
		.innerJoin(reference, eq(attachment.referenceId, reference.id))
		.where(and(...conditions))
		.orderBy(sql`${attachment.createdAt} desc`);
}

export async function getAttachmentForDownload(id: string, libraryId: string) {
	const [row] = await db
		.select({ attachment, libraryId: reference.libraryId })
		.from(attachment)
		.innerJoin(reference, eq(attachment.referenceId, reference.id))
		.where(and(eq(attachment.id, id), eq(reference.libraryId, libraryId)));
	if (!row) return null;
	const data = await getStorage().get(row.attachment.storageKey);
	if (data == null) return null; // blob missing from storage
	return { ...row.attachment, data };
}

export async function deleteAttachment(libraryId: string, id: string) {
	const [row] = await db
		.select({
			id: attachment.id,
			storageKey: attachment.storageKey,
			libraryId: reference.libraryId
		})
		.from(attachment)
		.innerJoin(reference, eq(attachment.referenceId, reference.id))
		.where(and(eq(attachment.id, id), eq(reference.libraryId, libraryId)));
	if (!row) return false;
	await db.delete(attachment).where(eq(attachment.id, id));
	// Remove the blob only when no other attachment row still references it.
	const [{ remaining }] = await db
		.select({ remaining: sql`count(*)::int` })
		.from(attachment)
		.where(eq(attachment.storageKey, row.storageKey));
	if ((remaining ?? 0) === 0) await getStorage().delete(row.storageKey);
	await recordChange(db, {
		libraryId: row.libraryId,
		entityType: 'attachment',
		entityId: id,
		op: 'delete',
		payload: null
	});
	return true;
}
