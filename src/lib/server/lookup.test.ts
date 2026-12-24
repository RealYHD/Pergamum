/**
 * Lookup mapper tests — offline, against trimmed real payloads captured from
 * the live APIs (Crossref works message, Open Library isbn record, arXiv
 * Atom entry), plus dispatch classification. No network in CI.
 */
import { describe, expect, it } from 'vitest';
import { crossrefMessageToDraft } from './lookup/crossref.js';
import { openlibraryToDraft } from './lookup/openlibrary.js';
import { arxivAtomToDraft } from './lookup/arxiv.js';
import { classify } from './lookup/index.js';

const CROSSREF_MESSAGE = {
	title: ['Onset of deglacial warming in West Antarctica driven by local orbital forcing'],
	'container-title': ['Nature'],
	type: 'journal-article',
	author: [{ name: 'WAIS Divide Project Members' }],
	issued: { 'date-parts': [[2013]] },
	page: '440-444',
	volume: '500',
	issue: '7463',
	publisher: 'Springer',
	DOI: '10.1038/nature12376',
	URL: 'https://doi.org/10.1038/nature12376',
	ISBN: ['978-1-234-56'],
	subject: ['Earth science'],
	abstract: '<jats:p>abstract text</jats:p>'
};

const OPENLIBRARY_RECORD = {
	title: 'Example Book',
	authors: [{ name: 'Jane Doe' }],
	publishers: [{ name: 'Publisher' }],
	publish_date: '2020',
	number_of_pages: 320
};

const ARXIV_FEED =
	'<feed><entry><title>Attention &amp; All You Need</title><summary>We propose.</summary>' +
	'<author><name>A</name></author><published>2017-06-12T00:00:00Z</published>' +
	'<arxiv:journal_ref>NIPS 2017</arxiv:journal_ref><arxiv:doi>10.5555/x</arxiv:doi></entry></feed>';

describe('lookup mappers', () => {
	it('maps a Crossref works message', () => {
		const draft = crossrefMessageToDraft(CROSSREF_MESSAGE);
		expect(draft.title).toBe(
			'Onset of deglacial warming in West Antarctica driven by local orbital forcing'
		);
		expect(draft.journal).toBe('Nature');
		expect(draft.entryType).toBe('article');
		expect(draft.authors).toEqual(['WAIS Divide Project Members']);
		expect(draft.year).toBe(2013);
		expect(draft.pages).toBe('440-444');
		expect(draft.volume).toBe('500');
		expect(draft.issue).toBe('7463');
		expect(draft.publisher).toBe('Springer');
		expect(draft.isbn).toBe('978-1-234-56');
		expect(draft.doi).toBe('10.1038/nature12376');
		expect(draft.abstract).toBe('abstract text');
		expect(draft.keywords).toBe('Earth science');
	});

	it('maps an Open Library isbn record', () => {
		const draft = openlibraryToDraft(OPENLIBRARY_RECORD, '9780306406157');
		expect(draft.title).toBe('Example Book');
		expect(draft.authors).toEqual(['Jane Doe']);
		expect(draft.publisher).toBe('Publisher');
		expect(draft.year).toBe(2020);
		expect(draft.isbn).toBe('9780306406157');
		expect(draft.extra).toEqual({ numberOfPages: '320' });
	});

	it('maps an arXiv Atom entry, decoding entities', () => {
		const draft = arxivAtomToDraft(ARXIV_FEED, '1706.03762');
		expect(draft.title).toBe('Attention & All You Need');
		expect(draft.authors).toEqual(['A']);
		expect(draft.year).toBe(2017);
		expect(draft.abstract).toBe('We propose.');
		expect(draft.doi).toBe('10.5555/x');
		expect(draft.journal).toBe('NIPS 2017');
		expect(draft.entryType).toBe('article');
		expect(draft.extra).toEqual({ arxivId: '1706.03762', journalRef: 'NIPS 2017' });
	});

	it('treats an entry-less arXiv feed as not found', () => {
		expect(() => arxivAtomToDraft('<feed></feed>', '9999.00000')).toThrow('not found');
	});
});

describe('classify', () => {
	it('routes DOI, arXiv and ISBN identifiers', () => {
		expect(classify('10.1038/nature12376')).toBe('crossref');
		expect(classify('1706.03762')).toBe('arxiv');
		expect(classify('1706.03762v2')).toBe('arxiv');
		expect(classify('9780306406157')).toBe('openlibrary');
		expect(classify('978-0-306-40615-7')).toBe('openlibrary');
		expect(classify('0-306-40615-2')).toBe('openlibrary');
	});

	it('rejects unsupported identifiers', () => {
		expect(() => classify('hello')).toThrow('unsupported identifier');
		expect(() => classify('12345')).toThrow('unsupported identifier');
	});
});
