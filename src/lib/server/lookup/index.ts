/**
 * Metadata lookup dispatch (Phase 2): DOI -> Crossref, arXiv id -> arXiv,
 * ISBN (10/13, hyphens tolerated) -> Open Library. Mappers are pure and
 * offline-testable; fetch wrappers live beside them.
 */
import type { ReferenceInput } from '../services/references.js';
import { fetchCrossref } from './crossref.js';
import { fetchOpenLibrary } from './openlibrary.js';
import { fetchArxiv } from './arxiv.js';

export type LookupSource = 'crossref' | 'openlibrary' | 'arxiv';

/**
 * Clients (web capture box, browser extension) may prefix identifiers
 * ("arxiv:1706.03762", "isbn:978..."); strip before classifying/fetching.
 */
function normalizeIdentifier(identifier: string): string {
	return identifier.trim().replace(/^(arxiv|isbn):/i, '');
}

export function classify(identifier: string): LookupSource {
	const id = normalizeIdentifier(identifier);
	if (/^10\.\d{4,9}\//.test(id)) return 'crossref';
	if (/^\d{4}\.\d{4,5}(v\d+)?$/.test(id)) return 'arxiv';
	if (/^\d{9}[\dXx]$|^\d{13}$|^(\d+-)+\d[-\dXx]*$/.test(id)) {
		const digits = id.replace(/[^\dXx]/g, '');
		if (digits.length === 10 || digits.length === 13) return 'openlibrary';
	}
	throw new Error('unsupported identifier');
}

export interface LookupResult {
	source: LookupSource;
	draft: Partial<ReferenceInput>;
}

export async function lookupMetadata(identifier: string, contact?: string): Promise<LookupResult> {
	const id = normalizeIdentifier(identifier);
	const source = classify(id);
	let draft: Partial<ReferenceInput>;
	if (source === 'crossref') draft = await fetchCrossref(id, contact);
	else if (source === 'arxiv') draft = await fetchArxiv(id);
	else draft = await fetchOpenLibrary(id);
	return { source, draft };
}
