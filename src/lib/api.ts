/**
 * Typed browser-side fetch client for the Pergamum REST API.
 *
 * Pages load data server-side via the services; every mutation from the UI
 * goes through here so the API (and its change_log) stays the single write
 * path. Shapes mirror src/routes/api/** — read those before changing this.
 *
 * Library scoping: functions whose route reads `?libraryId=` accept an
 * optional trailing `libraryId`; undefined falls back to the server's
 * default-library resolution.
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

export interface MemberSummary {
	userId: string;
	name: string;
	email: string;
	role: 'owner' | 'editor' | 'viewer';
	createdAt: string;
}

export interface InviteSummary {
	id: string;
	email: string;
	role: 'editor' | 'viewer';
	expiresAt: string;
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

/**
 * Append `libraryId` to an API path's query string when a library is pinned
 * (library switcher seam); omitted entirely when undefined.
 */
function withLibraryId(path: string, libraryId?: string): string {
	if (!libraryId) return path;
	const join = path.includes('?') ? '&' : '?';
	return `${path}${join}libraryId=${encodeURIComponent(libraryId)}`;
}

export function listReferences(
	params: {
		search?: string;
		tagIds?: string[];
		collectionId?: string;
		limit?: number;
		offset?: number;
		libraryId?: string;
	} = {}
): Promise<{ references: ReferenceSummary[]; count: number }> {
	const sp = new URLSearchParams();
	if (params.search) sp.set('search', params.search);
	if (params.tagIds?.length) sp.set('tagIds', params.tagIds.join(','));
	if (params.collectionId) sp.set('collectionId', params.collectionId);
	if (params.limit !== undefined) sp.set('limit', String(params.limit));
	if (params.offset !== undefined) sp.set('offset', String(params.offset));
	if (params.libraryId) sp.set('libraryId', params.libraryId);
	const query = sp.toString();
	return request(query ? `/api/references?${query}` : '/api/references');
}

export function getReference(id: string, libraryId?: string): Promise<ReferenceSummary> {
	return request(withLibraryId(`/api/references/${id}`, libraryId));
}

export function createReference(
	input: ReferenceInput,
	libraryId?: string
): Promise<ReferenceSummary> {
	return request(withLibraryId('/api/references', libraryId), {
		method: 'POST',
		body: JSON.stringify(input)
	});
}

export function updateReference(
	id: string,
	patch: Partial<ReferenceInput>,
	libraryId?: string
): Promise<ReferenceSummary> {
	return request(withLibraryId(`/api/references/${id}`, libraryId), {
		method: 'PATCH',
		body: JSON.stringify(patch)
	});
}

export function deleteReference(id: string, libraryId?: string): Promise<unknown> {
	return request(withLibraryId(`/api/references/${id}`, libraryId), { method: 'DELETE' });
}

export function importText(
	format: 'bibtex' | 'ris',
	text: string,
	libraryId?: string
): Promise<ImportReport> {
	return request(withLibraryId(`/api/import?format=${format}`, libraryId), {
		method: 'POST',
		body: text
	});
}

export async function exportText(format: 'bibtex' | 'ris', libraryId?: string): Promise<string> {
	const res = await fetch(withLibraryId(`/api/export?format=${format}`, libraryId));
	if (!res.ok) throw new Error(`export failed (${res.status})`);
	return res.text();
}

export function lookup(identifier: string): Promise<LookupResult> {
	return request('/api/lookup', { method: 'POST', body: JSON.stringify({ identifier }) });
}

export async function listAttachments(
	referenceId: string,
	libraryId?: string
): Promise<AttachmentSummary[]> {
	const res = await request<{ attachments: AttachmentSummary[] }>(
		withLibraryId(`/api/references/${referenceId}/attachments`, libraryId)
	);
	return res.attachments;
}

export function uploadAttachment(
	referenceId: string,
	file: File,
	libraryId?: string
): Promise<AttachmentSummary> {
	const form = new FormData();
	form.set('file', file);
	return request(withLibraryId(`/api/references/${referenceId}/attachments`, libraryId), {
		method: 'POST',
		body: form
	});
}

export function deleteAttachment(id: string, libraryId?: string): Promise<unknown> {
	return request(withLibraryId(`/api/attachments/${id}`, libraryId), { method: 'DELETE' });
}

export function attachmentDownloadUrl(id: string, libraryId?: string): string {
	return withLibraryId(`/api/attachments/${id}?download=1`, libraryId);
}

export function attachmentInlineUrl(id: string, libraryId?: string): string {
	return withLibraryId(`/api/attachments/${id}`, libraryId);
}

/** Server-side PDF snapshot: fetch the reference's PDF (URL/DOI) and store it. */
export function fetchPdf(
	referenceId: string,
	url?: string,
	libraryId?: string
): Promise<AttachmentSummary> {
	return request(withLibraryId(`/api/references/${referenceId}/fetch-pdf`, libraryId), {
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

export function listTags(libraryId?: string): Promise<TagSummary[]> {
	return request(withLibraryId('/api/tags', libraryId));
}

export function createTag(
	input: { name: string; color?: string },
	libraryId?: string
): Promise<TagSummary> {
	return request(withLibraryId('/api/tags', libraryId), {
		method: 'POST',
		body: JSON.stringify(input)
	});
}

export function deleteTag(id: string, libraryId?: string): Promise<unknown> {
	return request(withLibraryId(`/api/tags/${id}`, libraryId), { method: 'DELETE' });
}

export function listCollections(libraryId?: string): Promise<CollectionSummary[]> {
	return request(withLibraryId('/api/collections', libraryId));
}

export function createCollection(
	input: { name: string; parentId?: string },
	libraryId?: string
): Promise<CollectionSummary> {
	return request(withLibraryId('/api/collections', libraryId), {
		method: 'POST',
		body: JSON.stringify(input)
	});
}

export function deleteCollection(id: string, libraryId?: string): Promise<unknown> {
	return request(withLibraryId(`/api/collections/${id}`, libraryId), { method: 'DELETE' });
}

export function listCollectionReferences(
	collectionId: string,
	libraryId?: string
): Promise<{ members: Array<{ reference: ReferenceSummary }> }> {
	return request(withLibraryId(`/api/collections/${collectionId}/references`, libraryId));
}

export function addReferenceToCollection(
	collectionId: string,
	referenceId: string,
	libraryId?: string
): Promise<unknown> {
	return request(withLibraryId(`/api/collections/${collectionId}/references`, libraryId), {
		method: 'POST',
		body: JSON.stringify({ referenceId })
	});
}

export function removeReferenceFromCollection(
	collectionId: string,
	referenceId: string,
	libraryId?: string
): Promise<unknown> {
	return request(
		withLibraryId(
			`/api/collections/${collectionId}/references?referenceId=${encodeURIComponent(referenceId)}`,
			libraryId
		),
		{ method: 'DELETE' }
	);
}

/**
 * Every library the caller belongs to: {id, name, role}, oldest first —
 * the client-side view of GET /api/libraries (library switcher seam).
 */
export async function listLibraries(): Promise<
	Array<{ id: string; name: string; role: 'owner' | 'editor' | 'viewer' }>
> {
	const res = await request<{
		libraries: Array<{ id: string; name: string; role: 'owner' | 'editor' | 'viewer' }>;
	}>('/api/libraries');
	return res.libraries;
}

/**
 * Library members/invites: the library id lives in the path
 * (/api/libraries/<id>/members), so these never take ?libraryId=.
 * Owner-only for writes — the API enforces it, this just surfaces errors.
 */
export async function listMembers(libraryId: string): Promise<MemberSummary[]> {
	const res = await request<{ members: MemberSummary[] }>(
		`/api/libraries/${encodeURIComponent(libraryId)}/members`
	);
	return res.members;
}

export function setMemberRole(
	libraryId: string,
	userId: string,
	role: 'editor' | 'viewer'
): Promise<unknown> {
	return request(
		`/api/libraries/${encodeURIComponent(libraryId)}/members/${encodeURIComponent(userId)}`,
		{ method: 'PATCH', body: JSON.stringify({ role }) }
	);
}

export function removeMember(libraryId: string, userId: string): Promise<void> {
	return request(
		`/api/libraries/${encodeURIComponent(libraryId)}/members/${encodeURIComponent(userId)}`,
		{ method: 'DELETE' }
	);
}

export async function listInvites(libraryId: string): Promise<InviteSummary[]> {
	const res = await request<{ invites: InviteSummary[] }>(
		`/api/libraries/${encodeURIComponent(libraryId)}/invites`
	);
	return res.invites;
}

export function createInvite(
	libraryId: string,
	input: { email: string; role: 'editor' | 'viewer' }
): Promise<{ invite: InviteSummary; token: string }> {
	return request(`/api/libraries/${encodeURIComponent(libraryId)}/invites`, {
		method: 'POST',
		body: JSON.stringify(input)
	});
}

export function revokeInvite(libraryId: string, inviteId: string): Promise<void> {
	return request(
		`/api/libraries/${encodeURIComponent(libraryId)}/invites/${encodeURIComponent(inviteId)}`,
		{ method: 'DELETE' }
	);
}
