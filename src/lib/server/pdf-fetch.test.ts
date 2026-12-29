import { describe, expect, it } from 'vitest';
import { isPdfBytes } from './services/pdf-fetch.js';

describe('isPdfBytes', () => {
	it('accepts a PDF header at offset 0', () => {
		expect(isPdfBytes(new TextEncoder().encode('%PDF-1.7\n...'))).toBe(true);
	});

	it('accepts a PDF header after leading junk', () => {
		expect(isPdfBytes(new TextEncoder().encode('junk%PDF-1.4'))).toBe(true);
	});

	it('rejects HTML landing pages', () => {
		expect(isPdfBytes(new TextEncoder().encode('<html><head><title>paper</title>'))).toBe(false);
	});

	it('rejects empty bodies', () => {
		expect(isPdfBytes(new Uint8Array())).toBe(false);
	});
});
