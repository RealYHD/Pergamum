import { describe, it, expect } from 'vitest';
import { parseAuthor, toCslItem } from './csl/to-csl-json.js';
import { renderCitations } from './csl/engine.js';
import { listStyles, readStyle, styleUsesSuperscript } from './csl/styles.js';

const FIXTURES = [
	{
		id: 'a1',
		type: 'article-journal',
		title: 'Attention Is All You Need',
		author: [
			{ family: 'Vaswani', given: 'Ashish' },
			{ family: 'Shazeer', given: 'Noam' },
			{ family: 'Parmar', given: 'Niki' }
		],
		issued: { 'date-parts': [[2017]] },
		'container-title': 'NeurIPS',
		volume: '30',
		DOI: '10.48550/arXiv.1706.03762'
	},
	{
		id: 'b1',
		type: 'book',
		title: 'The Elements of Style',
		author: [{ family: 'Strunk', given: 'William' }],
		issued: { 'date-parts': [[1999]] },
		publisher: 'Longman'
	}
] as const;

function mustStyle(id: string): string {
	const xml = readStyle(id);
	if (xml === null) throw new Error(`style missing: ${id}`);
	return xml;
}

describe('csl mapping', () => {
	it('parses "Family, Given" author strings', () => {
		expect(parseAuthor('Vaswani, Ashish')).toEqual({ family: 'Vaswani', given: 'Ashish' });
		expect(parseAuthor('Aristotle')).toEqual({ family: 'Aristotle' });
	});

	it('maps reference fields onto CSL-JSON', () => {
		const item = toCslItem({
			id: 'x1',
			citationKey: 'x1',
			entryType: 'article',
			title: 'T',
			authors: ['Doe, J.'],
			year: 2020,
			journal: 'Some Journal',
			doi: '10.1/x'
		});
		expect(item.type).toBe('article-journal');
		expect(item.author).toEqual([{ family: 'Doe', given: 'J.' }]);
		expect(item.issued).toEqual({ 'date-parts': [[2020]] });
		expect(item['container-title']).toBe('Some Journal');
		expect(item.DOI).toBe('10.1/x');
	});
});

describe('csl styles', () => {
	it('lists bundled styles and rejects unknown ids', () => {
		const ids = listStyles().map((style) => style.id);
		expect(ids).toContain('apa');
		expect(ids).toContain('ieee');
		expect(readStyle('apa')).not.toBeNull();
		expect(readStyle('no-such-style')).toBeNull();
		expect(readStyle('../escape')).toBeNull();
	});
});

describe('citation rendering (phase 5 gate)', () => {
	it('renders APA citations and bibliography for the fixtures', async () => {
		const result = await renderCitations([...FIXTURES], mustStyle('apa'), 'text', [['a1', 'b1']]);
		expect(result.citations[0]).toContain('et al., 2017');
		expect(result.citations[0]).toContain('1999');
		expect(result.bibliography).toHaveLength(2);
		expect(result.bibliography.join(' ')).toContain('The Elements of Style');
		expect(result.bibliography.join(' ')).toContain('Attention Is All You Need');
	});

	it('renders IEEE differently (style switching)', async () => {
		const apa = await renderCitations([...FIXTURES], mustStyle('apa'), 'text', [['a1', 'b1']]);
		const ieeeResult = await renderCitations([...FIXTURES], mustStyle('ieee'), 'text', [
			['a1', 'b1']
		]);
		expect(ieeeResult.citations[0]).toContain('[1]');
		expect(ieeeResult.citations[0]).toContain('[2]');
		expect(ieeeResult.citations[0]).not.toBe(apa.citations[0]);
		expect(ieeeResult.bibliography.join(' ')).toContain('Attention Is All You Need');
	});

	it('renders one citation per cluster in order', async () => {
		const result = await renderCitations([...FIXTURES], mustStyle('apa'), 'text', [['a1'], ['b1']]);
		expect(result.citations).toHaveLength(2);
		expect(result.citations[0]).toContain('2017');
		expect(result.citations[1]).toContain('1999');
	});

	it('combines multiple keys of one mark into a single citation', async () => {
		const result = await renderCitations([...FIXTURES], mustStyle('apa'), 'text', [['a1', 'b1']]);
		expect(result.citations).toHaveLength(1);
		expect(result.citations[0]).toContain('2017');
		expect(result.citations[0]).toContain('1999');
	});

	it('numbers numeric-style clusters in document order', async () => {
		const result = await renderCitations([...FIXTURES], mustStyle('nature'), 'text', [
			['a1'],
			['b1']
		]);
		expect(result.citations).toEqual(['1', '2']);
	});

	it('flags superscript styles and lists nature', () => {
		expect(styleUsesSuperscript('nature')).toBe(true);
		expect(styleUsesSuperscript('apa')).toBe(false);
		expect(listStyles().map((s) => s.id)).toContain('nature');
	});
});
