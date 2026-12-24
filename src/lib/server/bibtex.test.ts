/**
 * BibTeX codec tests: parse fidelity, @string resolution, comment/escape
 * handling, mapping onto the Reference model, and the entry-level
 * round-trip contract (parse -> serialize -> parse is structurally stable;
 * serialize is deterministic). Fixtures follow JabRef export conventions
 * (braced values, two-space indent, no @string macros in the main fixture;
 * a separate fixture exercises @string + quoted values).
 */
import { describe, expect, it } from 'vitest';
import { parseBibtex, type BibEntry } from './bibtex/parser.js';
import { serializeBibtex } from './bibtex/serializer.js';
import { entryToReferenceInput, referenceInputToEntry, splitAuthors } from './bibtex/mapping.js';

const entryAt = (entries: BibEntry[], index: number): BibEntry => {
	const entry = entries[index];
	if (!entry) throw new Error(`fixture parse produced no entry at ${index}`);
	return entry;
};

const JABREF_STYLE = `@article{smith2020dna,
  title = {A {DNA}-based study of {Pergamum}},
  author = {Smith, John and {de la Cruz}, Maria},
  journal = {Journal of Testing},
  year = {2020},
  volume = {42},
  number = {3},
  pages = {100--110},
  doi = {10.9999/jt.2020.3},
  keywords = {dna, pergamon},
  abstract = {We study {DNA} in archives.},
  month = mar,
  customField = {kept in extra},
  url = {http://example.org/x}
}

@misc{unicode2022,
  title = {Unicode: caf\\'e — 日本語 \\& \\% test},
  year = {2022}
}
`;

const STRING_AND_QUOTES = `@string{ieee = {IEEE Transactions}}

@inproceedings{johnson2021,
  title = "Quoted title with \\"escapes\\"",
  booktitle = ieee # { on Robotics},
  year = {2021},
  pages = {1--8}
}

% A comment line between entries, ignored.
`;

describe('parseBibtex', () => {
	it('parses entries, keys, types and fields', () => {
		const { entries } = parseBibtex(JABREF_STYLE);
		expect(entries).toHaveLength(2);
		expect(entries[0]?.type).toBe('article');
		expect(entries[0]?.key).toBe('smith2020dna');
		expect(entries[0]?.fields.title).toBe('A {DNA}-based study of {Pergamum}');
		expect(entries[0]?.fields.number).toBe('3');
		// Bare identifier (month macro not defined) passes through verbatim.
		expect(entries[0]?.fields.month).toBe('mar');
		expect(entries[1]?.fields.title).toContain("caf\\'e");
		expect(entries[1]?.fields.title).toContain('\\&');
	});

	it('resolves @string concatenation and skips comments', () => {
		const { entries, strings } = parseBibtex(STRING_AND_QUOTES);
		expect(strings.ieee).toBe('IEEE Transactions');
		expect(entries).toHaveLength(1);
		expect(entries[0]?.fields.booktitle).toBe('IEEE Transactions on Robotics');
		expect(entries[0]?.fields.title).toBe('Quoted title with \\"escapes\\"');
	});

	it('keeps unknown fields for the extra bag', () => {
		const { entries } = parseBibtex(JABREF_STYLE);
		expect(entries[0]?.fields.customField).toBe('kept in extra');
	});
});

describe('bibtex mapping', () => {
	it('splits authors on " and " and maps known fields', () => {
		expect(splitAuthors('Smith, John and {de la Cruz}, Maria')).toEqual([
			'Smith, John',
			'{de la Cruz}, Maria'
		]);
		const { entries } = parseBibtex(JABREF_STYLE);
		const input = entryToReferenceInput(entryAt(entries, 0));
		expect(input.citationKey).toBe('smith2020dna');
		expect(input.entryType).toBe('article');
		expect(input.authors).toEqual(['Smith, John', '{de la Cruz}, Maria']);
		expect(input.year).toBe(2020);
		expect(input.issue).toBe('3');
		expect(input.doi).toBe('10.9999/jt.2020.3');
		expect(input.extra).toEqual({ customField: 'kept in extra', month: 'mar' });
	});

	it('round-trips a ReferenceInput through entry <-> mapping', () => {
		const { entries } = parseBibtex(JABREF_STYLE);
		const input = entryToReferenceInput(entryAt(entries, 0));
		const back = referenceInputToEntry(input);
		expect(back.key).toBe('smith2020dna');
		expect(back.fields.author).toBe('Smith, John and {de la Cruz}, Maria');
		expect(back.fields.number).toBe('3');
		expect(back.fields.customField).toBe('kept in extra');
	});
});

describe('serializeBibtex', () => {
	it('is deterministic and round-trips structurally', () => {
		const first = parseBibtex(JABREF_STYLE + '\n' + STRING_AND_QUOTES);
		const once = serializeBibtex(first.entries);
		const second = parseBibtex(once);
		const twice = serializeBibtex(second.entries);
		expect(twice).toBe(once); // serialization is stable
		expect(second.entries).toEqual(first.entries); // structural round-trip
	});

	it('escapes stray closers so hand-supplied values stay well-formed', () => {
		const out = serializeBibtex([{ type: 'misc', key: 'k', fields: { note: 'a } b' } }]);
		const parsed = parseBibtex(out);
		expect(parsed.entries[0]?.fields.note).toBe('a \\} b');
	});
});
