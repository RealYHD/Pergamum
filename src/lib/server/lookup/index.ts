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

export function classify(identifier: string): LookupSource {
	if (/^10\.\d{4,9}\//.test(identifier)) return 'crossref';
	if (/^\d{4}\.\d{4,5}(v\d+)?$/.test(identifier)) return 'arxiv';
	if (/^\d{9}[\dXx]$|^\d{13}$|^(\d+-)+\d[-\dXx]*$/.test(identifier)) {
		const digits = identifier.replace(/[^\dXx]/g, '');
		if (digits.length === 10 || digits.length === 13) return 'openlibrary';
	}
	throw new Error('unsupported identifier');
}

export interface LookupResult {
	source: LookupSource;
	draft: Partial<ReferenceInput>;
}

export async function lookupMetadata(identifier: string, contact?: string): Promise<LookupResult> {
	const source = classify(identifier);
	let draft: Partial<ReferenceInput>;
	if (source === 'crossref') draft = await fetchCrossref(identifier, contact);
	else if (source === 'arxiv') draft = await fetchArxiv(identifier);
	else draft = await fetchOpenLibrary(identifier);
	return { source, draft };
}
