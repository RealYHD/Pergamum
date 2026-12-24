/**
 * RIS <-> Pergamum Reference mapping.
 *
 * RIS carries no citation keys, so the import layer supplies one
 * (recordToReferenceInput takes it as an argument). TY codes map to
 * BibTeX-style entry types (THES is generic in RIS; phdthesis is the closest
 * BibTeX type — documented assumption). Unmapped/extra tags land in `extra`.
 */
import type { ReferenceInput } from '../services/references.js';
import type { RisRecord } from './parser.js';

const TYPE_MAP: Record<string, string> = {
	JOUR: 'article',
	MAGAZINE: 'article',
	NEWSPAPER: 'article',
	BOOK: 'book',
	CHAP: 'inbook',
	CONF: 'inproceedings',
	CPAPER: 'inproceedings',
	RPRT: 'techreport',
	THES: 'phdthesis',
	PAT: 'misc',
	ELEC: 'misc',
	GEN: 'misc'
};

// Reverse map is first-wins: JOUR is the canonical export type for 'article'
// (several RIS tags map onto the same Pergamum entry type).
const REVERSE_TYPE_MAP: Record<string, string> = {};
for (const [tag, type] of Object.entries(TYPE_MAP)) {
	if (!(type in REVERSE_TYPE_MAP)) REVERSE_TYPE_MAP[type] = tag;
}

/** Tags handled explicitly by the mapping; everything else goes to extra. */
const KNOWN_TAGS = new Set([
	'TY',
	'TI',
	'AU',
	'Y2',
	'PY',
	'DA',
	'JO',
	'J2',
	'T2',
	'VL',
	'IS',
	'SP',
	'EP',
	'DO',
	'UR',
	'KW',
	'N1',
	'N2',
	'AB',
	'PB',
	'CY',
	'SN',
	'LA',
	'ET',
	'ST'
]);

export function recordToReferenceInput(record: RisRecord, citationKey: string): ReferenceInput {
	const tags = record.tags;
	const first = (tag: string): string | undefined => {
		const values = tags[tag];
		return values && values.length > 0 ? values[0] : undefined;
	};
	const extra: Record<string, string> = {};
	const input: ReferenceInput = {
		citationKey,
		entryType: TYPE_MAP[first('TY') ?? ''] ?? 'misc',
		extra
	};
	if (first('TI')) input.title = first('TI');
	if (tags.AU) {
		input.authors = tags.AU.map((author) => author.trim()).filter((author) => author !== '');
	}
	const journal = first('JO') ?? first('J2');
	if (journal) input.journal = journal;
	const dateSource = first('PY') ?? first('DA') ?? first('Y2');
	if (dateSource) {
		const yearMatch = /^(\d{4})/.exec(dateSource.trim());
		if (yearMatch) input.year = Number.parseInt(yearMatch[1] ?? '0', 10);
		else extra.date = dateSource;
	}
	if (first('VL')) input.volume = first('VL');
	if (first('IS')) input.issue = first('IS');
	const sp = first('SP');
	const ep = first('EP');
	if (sp && ep) input.pages = `${sp}-${ep}`;
	else if (sp ?? ep) input.pages = sp ?? ep;
	if (first('DO')) input.doi = first('DO');
	if (first('UR')) input.url = first('UR');
	if (tags.KW)
		input.keywords = tags.KW.map((kw) => kw.trim())
			.filter(Boolean)
			.join(', ');
	const abstract = first('N1') ?? first('N2') ?? first('AB');
	if (abstract) input.abstract = abstract;
	if (first('PB')) input.publisher = first('PB');
	if (first('SN')) input.isbn = first('SN');
	if (first('LA')) input.language = first('LA');
	if (first('ET')) input.edition = first('ET');
	for (const [tag, values] of Object.entries(tags)) {
		if (KNOWN_TAGS.has(tag) || values.length === 0) continue;
		extra[tag] = values[0] ?? '';
	}
	// Series/place-ish known tags that Pergamum has no column for: keep them.
	const t2 = first('T2');
	if (t2) extra.T2 = t2;
	const cy = first('CY');
	if (cy) extra.CY = cy;
	const st = first('ST');
	if (st) extra.ST = st;
	return input;
}

export function referenceInputToRecord(input: ReferenceInput): RisRecord {
	const tags: Record<string, string[]> = {};
	const push = (tag: string, value: string): void => {
		if (value !== '') (tags[tag] ??= []).push(value);
	};
	const typeTag = REVERSE_TYPE_MAP[input.entryType ?? ''] ?? 'GEN';
	push('TY', typeTag);
	push('TI', input.title ?? '');
	for (const author of input.authors ?? []) push('AU', author);
	push('JO', input.journal ?? '');
	if (input.year != null) push('PY', String(input.year));
	push('DA', input.date ?? '');
	push('VL', input.volume ?? '');
	push('IS', input.issue ?? '');
	const pages = input.pages ?? '';
	const pagesMatch = /^(\d+)\s*[-–]+\s*(\d+)$/.exec(pages);
	if (pagesMatch) {
		push('SP', pagesMatch[1] ?? '');
		push('EP', pagesMatch[2] ?? '');
	} else {
		push('SP', pages);
	}
	push('DO', input.doi ?? '');
	push('UR', input.url ?? '');
	for (const keyword of (input.keywords ?? '').split(',')) {
		push('KW', keyword.trim());
	}
	push('N1', input.abstract ?? '');
	push('PB', input.publisher ?? '');
	push('SN', input.isbn ?? '');
	push('LA', input.language ?? '');
	push('ET', input.edition ?? '');
	for (const [tag, value] of Object.entries(input.extra ?? {})) {
		push(tag, value);
	}
	return { tags };
}
