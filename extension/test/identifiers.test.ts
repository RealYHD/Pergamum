import { describe, it, expect } from 'vitest';
import { detectIdentifier } from '../src/lib/identifiers';
describe('detectIdentifier', () => {
  it('doi', () => expect(detectIdentifier('https://doi.org/10.1038/s41586-020-2649-2')).toBe('10.1038/s41586-020-2649-2'));
  it('arxiv', () => expect(detectIdentifier('arXiv:2301.00001')).toBe('arxiv:2301.00001'));
	it('isbn', () =>
		expect(detectIdentifier('ISBN-13: 978-0306406157')).toBe('isbn:9780306406157')
	);
	it('none', () => expect(detectIdentifier('hello world')).toBeNull());
});