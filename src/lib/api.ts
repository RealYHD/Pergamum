/**
 * Typed browser-side fetch client for the Pergamum REST API.
 *
 * Pages load data server-side via the services; every mutation from the UI
 * goes through here so the API (and its change_log) stays the single write
 * path. Shapes mirror src/routes/api/** — read those before changing this.
 */
import type { ReferenceInput } from '#lib/server/services/references.js';

export type { ReferenceInput };

export interface TagSummary {
	id: string;
	name: string;
	color: string | null;
}

export interface ReferenceSummary extends ReferenceInput {
	id: string;
	tags: TagSummary[];
}

export interface CollectionSummary {
	id: string;
	name: string;
	parentId: string | null;
}

export interface AttachmentSummary {
	id: string;
	filename: string;
	mimeType: string;
	size: number;
	createdAt: string;
}

export interface ImportReport {
	imported: number;
	skipped: Array<{ hint: string; reason: string }>;
}

export interface LookupResult {
	source: 'crossref' | 'openlibrary' | 'arxiv';
	draft: Partial<ReferenceInput>;
}

export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
		this.name = 'ApiError';
	}
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const headers: Record<string, string> = {
		...(init?.headers as Record<string, string> | undefined)
	};
	if (init?.body !== undefined && !(init.body instanceof FormData) && !headers['Content-Type']) {
		headers['Content-Type'] = 'application/json';
	}
	const res = await fetch(path, { ...init, headers });
	if (!res.ok) {
		let message = `request failed (${res.status})`;
		try {
			const body = (await res.json()) as { error?: string };
			if (typeof body.error === 'string') message = body.error;
		} catch {
			// non-JSON error body
		}
		throw new ApiError(message, res.status);
	}
	if (res.status === 204) return undefined as T;
	return (await res.json()) as T;
}

export function listReferences(
	params: {
		search?: string;
		tagIds?: string[];
		collectionId?: string;
		limit?: number;
		offset?: number;
	} = {}
): Promise<{ references: ReferenceSummary[]; count: number }> {
	const sp = new URLSearchParams();
	if (params.search) sp.set('search', params.search);
	if (params.tagIds?.length) sp.set('tagIds', params.tagIds.join(','));
	if (params.collectionId) sp.set('collectionId', params.collectionId);
	if (params.limit !== undefined) sp.set('limit', String(params.limit));
	if (params.offset !== undefined) sp.set('offset', String(params.offset));
	const query = sp.toString();
	return request(query ? `/api/references?${query}` : '/api/references');
}

export function getReference(id: string): Promise<ReferenceSummary> {
	return request(`/api/references/${id}`);
}

export function createReference(input: ReferenceInput): Promise<ReferenceSummary> {
	return request('/api/references', { method: 'POST', body: JSON.stringify(input) });
}

export function updateReference(
	id: string,
	patch: Partial<ReferenceInput>
): Promise<ReferenceSummary> {
	return request(`/api/references/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export function deleteReference(id: string): Promise<unknown> {
	return request(`/api/references/${id}`, { method: 'DELETE' });
}

export function importText(format: 'bibtex' | 'ris', text: string): Promise<ImportReport> {
	return request(`/api/import?format=${format}`, { method: 'POST', body: text });
}

export async function exportText(format: 'bibtex' | 'ris'): Promise<string> {
	const res = await fetch(`/api/export?format=${format}`);
	if (!res.ok) throw new Error(`export failed (${res.status})`);
	return res.text();
}

export function lookup(identifier: string): Promise<LookupResult> {
	return request('/api/lookup', { method: 'POST', body: JSON.stringify({ identifier }) });
}

export async function listAttachments(referenceId: string): Promise<AttachmentSummary[]> {
	const res = await request<{ attachments: AttachmentSummary[] }>(
		`/api/references/${referenceId}/attachments`
	);
	return res.attachments;
}

export function uploadAttachment(referenceId: string, file: File): Promise<AttachmentSummary> {
	const form = new FormData();
	form.set('file', file);
	return request(`/api/references/${referenceId}/attachments`, { method: 'POST', body: form });
}

export function deleteAttachment(id: string): Promise<unknown> {
	return request(`/api/attachments/${id}`, { method: 'DELETE' });
}

export function attachmentDownloadUrl(id: string): string {
	return `/api/attachments/${id}?download=1`;
}

export function attachmentInlineUrl(id: string): string {
	return `/api/attachments/${id}`;
}

/** Server-side PDF snapshot: fetch the reference's PDF (URL/DOI) and store it. */
export function fetchPdf(referenceId: string, url?: string): Promise<AttachmentSummary> {
	return request(`/api/references/${referenceId}/fetch-pdf`, {
		method: 'POST',
		body: JSON.stringify(url ? { url } : {})
	});
}

export interface AnnotationRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface AnnotationSummary {
	id: string;
	attachmentId: string;
	page: number;
	type: 'highlight' | 'note';
	rects: AnnotationRect[];
	excerpt: string;
	comment: string;
	color: string;
	createdAt: string;
	updatedAt: string;
}

export type AnnotationInput = Omit<
	AnnotationSummary,
	'id' | 'attachmentId' | 'createdAt' | 'updatedAt'
>;

export function listAnnotations(attachmentId: string): Promise<AnnotationSummary[]> {
	return request(`/api/attachments/${attachmentId}/annotations`);
}

export function createAnnotation(
	attachmentId: string,
	input: AnnotationInput
): Promise<AnnotationSummary> {
	return request(`/api/attachments/${attachmentId}/annotations`, {
		method: 'POST',
		body: JSON.stringify(input)
	});
}

export function updateAnnotation(
	attachmentId: string,
	annotationId: string,
	patch: Partial<AnnotationInput>
): Promise<AnnotationSummary> {
	return request(`/api/attachments/${attachmentId}/annotations/${annotationId}`, {
		method: 'PATCH',
		body: JSON.stringify(patch)
	});
}

export function deleteAnnotation(attachmentId: string, annotationId: string): Promise<void> {
	return request(`/api/attachments/${attachmentId}/annotations/${annotationId}`, {
		method: 'DELETE'
	});
}

export interface TokenSummary {
	id: string;
	name: string;
	prefix: string;
	lastUsedAt: string | null;
	createdAt: string;
}

export function listTokens(): Promise<{ tokens: TokenSummary[] }> {
	return request('/api/tokens');
}

export function createToken(name: string): Promise<TokenSummary & { plaintext: string }> {
	return request('/api/tokens', { method: 'POST', body: JSON.stringify({ name }) });
}

export function revokeToken(id: string): Promise<void> {
	return request(`/api/tokens/${id}`, { method: 'DELETE' });
}

export interface CslStyleSummary {
	id: string;
	title: string;
}

export function listCslStyles(): Promise<{ styles: CslStyleSummary[] }> {
	return request('/api/csl/styles');
}

export function renderCitations(
	keys: string[],
	style: string,
	format: 'html' | 'text' = 'text'
): Promise<{ style: string; format: string; citations: string[]; bibliography: string[] }> {
	return request('/api/csl/render', {
		method: 'POST',
		body: JSON.stringify({ keys, style, format })
	});
}

export function listTags(): Promise<TagSummary[]> {
	return request('/api/tags');
}

export function createTag(input: { name: string; color?: string }): Promise<TagSummary> {
	return request('/api/tags', { method: 'POST', body: JSON.stringify(input) });
}

export function deleteTag(id: string): Promise<unknown> {
	return request(`/api/tags/${id}`, { method: 'DELETE' });
}

export function listCollections(): Promise<CollectionSummary[]> {
	return request('/api/collections');
}

export function createCollection(input: {
	name: string;
	parentId?: string;
}): Promise<CollectionSummary> {
	return request('/api/collections', { method: 'POST', body: JSON.stringify(input) });
}

export function deleteCollection(id: string): Promise<unknown> {
	return request(`/api/collections/${id}`, { method: 'DELETE' });
}

export function listCollectionReferences(
	collectionId: string
): Promise<{ members: Array<{ reference: ReferenceSummary }> }> {
	return request(`/api/collections/${collectionId}/references`);
}

export function addReferenceToCollection(
	collectionId: string,
	referenceId: string
): Promise<unknown> {
	return request(`/api/collections/${collectionId}/references`, {
		method: 'POST',
		body: JSON.stringify({ referenceId })
	});
}

export function removeReferenceFromCollection(
	collectionId: string,
	referenceId: string
): Promise<unknown> {
	return request(
		`/api/collections/${collectionId}/references?referenceId=${encodeURIComponent(referenceId)}`,
		{ method: 'DELETE' }
	);
}
