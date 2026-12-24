/**
 * Pure mapping from Pergamum references to CSL-JSON items (the input the
 * citeproc engine consumes). The engine itself is loaded separately in
 * engine.ts so the mapping stays unit-testable offline.
 */
import type { ReferenceInput } from '../services/references.js';

export interface CslItem {
	id: string;
	type: string;
	[key: string]: unknown;
}

/** BibTeX-ish entry types in our data model -> CSL item types. */
const TYPE_MAP: Record<string, string> = {
	article: 'article-journal',
	book: 'book',
	inproceedings: 'paper-conference',
	conference: 'paper-conference',
	incollection: 'chapter',
	techreport: 'report',
	report: 'report',
	thesis: 'thesis',
	patent: 'patent',
	booklet: 'book',
	manual: 'book',
	misc: 'document',
	unpublished: 'document'
};

/** "Vaswani, Ashish" -> { family, given }; bare names become the family. */
export function parseAuthor(raw: string): { family: string; given?: string } {
	const comma = raw.indexOf(',');
	if (comma === -1) return { family: raw.trim() };
	const family = raw.slice(0, comma).trim();
	const given = raw.slice(comma + 1).trim();
	return given ? { family, given } : { family };
}

export type CslSource = ReferenceInput & { id: string };

export function toCslItem(reference: CslSource): CslItem {
	const item: CslItem = {
		id: reference.id,
		type: TYPE_MAP[reference.entryType ?? ''] ?? 'document'
	};
	if (reference.title) item.title = reference.title;
	if (reference.authors && reference.authors.length > 0) {
		item.author = reference.authors.map(parseAuthor);
	}
	if (reference.year) item.issued = { 'date-parts': [[reference.year]] };
	if (reference.journal) item['container-title'] = reference.journal;
	if (reference.booktitle) item['container-title'] = reference.booktitle;
	if (reference.volume) item.volume = reference.volume;
	if (reference.issue) item.issue = reference.issue;
	if (reference.pages) item.page = reference.pages;
	if (reference.edition) item.edition = reference.edition;
	if (reference.publisher) item.publisher = reference.publisher;
	if (reference.doi) item.DOI = reference.doi;
	if (reference.url) item.URL = reference.url;
	if (reference.isbn) item.ISBN = reference.isbn;
	if (reference.issn) item.ISSN = reference.issn;
	if (reference.language) item.language = reference.language;
	return item;
}
