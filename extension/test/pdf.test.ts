import { describe, expect, it } from 'vitest';
import { filenameForPdfUrl, isPdfBytes, pdfCandidates } from '../src/lib/pdf';

describe('isPdfBytes', () => {
	it('accepts %PDF- at offset 0 and after leading junk', () => {
		expect(isPdfBytes(new TextEncoder().encode('%PDF-1.7'))).toBe(true);
		expect(isPdfBytes(new TextEncoder().encode('xx%PDF-1.4'))).toBe(true);
	});
	it('rejects HTML', () => {
		expect(isPdfBytes(new TextEncoder().encode('<html>'))).toBe(false);
	});
});

describe('pdfCandidates', () => {
	it('orders pdfUrl, .pdf url, arxiv, doi and dedupes', () => {
		expect(
			pdfCandidates({
				pdfUrl: 'https://example.org/paper.pdf',
				url: 'https://example.org/paper.pdf',
				doi: '10.1/abc',
				identifier: 'arxiv:1706.03762'
			})
		).toEqual([
			'https://example.org/paper.pdf',
			'https://arxiv.org/pdf/1706.03762',
			'https://doi.org/10.1/abc'
		]);
	});
	it('skips non-PDF urls and non-http candidates', () => {
		expect(pdfCandidates({ url: 'https://example.org/abs/1', doi: null })).toEqual([]);
	});
});

describe('filenameForPdfUrl', () => {
	it('uses a .pdf basename, else the fallback', () => {
		expect(filenameForPdfUrl('https://x.org/a/b%20c.pdf?v=1')).toBe('b c.pdf');
		expect(filenameForPdfUrl('https://x.org/abs/123')).toBe('paper.pdf');
	});
});
