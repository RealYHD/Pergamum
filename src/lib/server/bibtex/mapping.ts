/**
 * BibTeX <-> Pergamum Reference mapping.
 *
 * Known BibTeX fields map onto Reference columns; anything else lands in the
 * `extra` jsonb bag (plan: "BibTeX-derived fields + arbitrary key/value").
 * `author` splits/joins on BibTeX's " and " separator; the year field must
 * be numeric or it is kept in extra.
 */
import type { ReferenceInput } from '../services/references.js';
import type { BibEntry } from './parser.js';

/** BibTeX field name -> ReferenceInput column. */
const SIMPLE_FIELDS = {
	title: 'title',
	journal: 'journal',
	booktitle: 'booktitle',
	publisher: 'publisher',
	volume: 'volume',
	number: 'issue',
	pages: 'pages',
	edition: 'edition',
	doi: 'doi',
	url: 'url',
	isbn: 'isbn',
	issn: 'issn',
	abstract: 'abstract',
	keywords: 'keywords',
	language: 'language',
	date: 'date'
} as const satisfies Record<string, keyof ReferenceInput>;

export function splitAuthors(field: string): string[] {
	return field
		.split(/\s+and\s+/)
		.map((author) => author.trim())
		.filter((author) => author !== '');
}

export function joinAuthors(authors: string[]): string {
	return authors.join(' and ');
}

export function entryToReferenceInput(entry: BibEntry): ReferenceInput {
	const extra: Record<string, string> = {};
	const input: ReferenceInput = {
		citationKey: entry.key,
		entryType: entry.type,
		extra
	};
	for (const [field, value] of Object.entries(entry.fields)) {
		const lower = field.toLowerCase();
		if (lower === 'author') {
			input.authors = splitAuthors(value);
			continue;
		}
		if (lower === 'year') {
			const year = Number.parseInt(value, 10);
			if (Number.isFinite(year) && String(year) === value.trim()) {
				input.year = year;
			} else {
				extra[field] = value;
			}
			continue;
		}
		const column = SIMPLE_FIELDS[lower as keyof typeof SIMPLE_FIELDS];
		if (column) {
			// ReferenceInput has no index signature; the write target comes from
			// SIMPLE_FIELDS' keyof constraint, so this cast is safe.
			(input as unknown as Record<string, unknown>)[column] = value;
		} else {
			// Unknown fields keep their original case in the extra bag.
			extra[field] = value;
		}
	}
	return input;
}

const SIMPLE_EXPORT: ReadonlyArray<[keyof ReferenceInput, string]> = [
	['title', 'title'],
	['journal', 'journal'],
	['booktitle', 'booktitle'],
	['publisher', 'publisher'],
	['volume', 'volume'],
	['issue', 'number'],
	['pages', 'pages'],
	['edition', 'edition'],
	['doi', 'doi'],
	['url', 'url'],
	['isbn', 'isbn'],
	['issn', 'issn'],
	['abstract', 'abstract'],
	['keywords', 'keywords'],
	['language', 'language'],
	['date', 'date']
];

export function referenceInputToEntry(input: ReferenceInput): BibEntry {
	const fields: Record<string, string> = {};
	for (const [column, field] of SIMPLE_EXPORT) {
		const value = input[column];
		if (typeof value === 'string' && value !== '') fields[field] = value;
	}
	if (input.year != null) fields.year = String(input.year);
	if (input.authors && input.authors.length > 0) fields.author = joinAuthors(input.authors);
	for (const [key, value] of Object.entries(input.extra ?? {})) fields[key] = value;
	return { type: input.entryType ?? 'misc', key: input.citationKey, fields };
}
