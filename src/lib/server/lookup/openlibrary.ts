/**
 * Open Library client + pure mapper (Phase 2 lookup).
 *
 * Uses the modern /isbn/{isbn}.json endpoint: it 404s cleanly on unknown
 * ISBNs, unlike the legacy /api/books endpoint which fuzzy-matches bogus
 * ISBNs with HTTP 200 (verified).
 */
import type { ReferenceInput } from '../services/references.js';

export function openlibraryToDraft(payload: unknown, isbn: string): Partial<ReferenceInput> {
	const p = (payload ?? {}) as Record<string, unknown>;
	const draft: Partial<ReferenceInput> = {};
	if (typeof p.title === 'string') draft.title = p.title;
	const authors = Array.isArray(p.authors) ? p.authors : [];
	const auths = authors
		.map((a: unknown) => {
			const name = (a as Record<string, unknown>)?.name;
			return typeof name === 'string' ? name : '';
		})
		.filter(Boolean);
	if (auths.length) draft.authors = auths;
	const publishers = Array.isArray(p.publishers) ? p.publishers : [];
	const pub = publishers
		.map((x: unknown) => {
			const name = (x as Record<string, unknown>)?.name;
			return typeof name === 'string' ? name : '';
		})
		.filter(Boolean)[0];
	if (pub) draft.publisher = pub;
	const publishDate = typeof p.publish_date === 'string' ? p.publish_date : '';
	const yearMatch = publishDate.match(/(\d{4})/);
	if (yearMatch) draft.year = Number(yearMatch[1]);
	draft.isbn = isbn;
	const pages = typeof p.number_of_pages === 'number' ? p.number_of_pages : null;
	if (pages != null) draft.extra = { numberOfPages: String(pages) };
	return draft;
}

export async function fetchOpenLibrary(isbn: string): Promise<Partial<ReferenceInput>> {
	const url = `https://openlibrary.org/isbn/${encodeURIComponent(isbn)}.json`;
	const res = await fetch(url);
	if (res.status === 404) throw new Error('not found');
	if (!res.ok) throw new Error(`openlibrary ${res.status}`);
	const json: unknown = await res.json();
	return openlibraryToDraft(json, isbn);
}
