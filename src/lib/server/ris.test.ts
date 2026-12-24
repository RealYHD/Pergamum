/**
 * RIS codec tests: tag-line parsing (incl. CRLF), continuation lines,
 * repeatable tags, TY/ER framing, mapping onto the Reference model, and the
 * entry-level round-trip contract.
 */
import { describe, expect, it } from 'vitest';
import { parseRis, type RisRecord } from './ris/parser.js';
import { serializeRis } from './ris/serializer.js';
import { recordToReferenceInput, referenceInputToRecord } from './ris/mapping.js';

const recordAt = (records: RisRecord[], index: number): RisRecord => {
	const record = records[index];
	if (!record) throw new Error(`fixture parse produced no record at ${index}`);
	return record;
};

const RIS_FIXTURE = [
	'TY  - JOUR',
	'TI  - A RIS study of Pergamum',
	'AU  - Smith, John',
	'AU  - de la Cruz, Maria',
	'JO  - Journal of Testing',
	'PY  - 2020/01/01/',
	'VL  - 42',
	'IS  - 3',
	'SP  - 100',
	'EP  - 110',
	'DO  - 10.9999/jt.2020.3',
	'KW  - dna',
	'KW  - pergamon',
	'N1  - First line of the abstract.',
	'Second line of the abstract.',
	'UR  - http://example.org/x',
	'ST  - Studies in Testing',
	'ER  - ',
	'',
	'TY  - BOOK',
	'TI  - A RIS book',
	'PB  - Plenum Press',
	'SN  - 9780306406157',
	'CY  - New York',
	'ER  - '
].join('\r\n');

describe('parseRis', () => {
	it('parses records with CRLF, repeats, continuations and terminators', () => {
		const records = parseRis(RIS_FIXTURE);
		expect(records).toHaveLength(2);
		expect(records[0]?.tags.TY).toEqual(['JOUR']);
		expect(records[0]?.tags.AU).toEqual(['Smith, John', 'de la Cruz, Maria']);
		expect(records[0]?.tags.KW).toEqual(['dna', 'pergamon']);
		// Continuation line joins into the previous tag's value.
		expect(records[0]?.tags.N1).toEqual([
			'First line of the abstract. Second line of the abstract.'
		]);
		expect(records[1]?.tags.SN).toEqual(['9780306406157']);
	});

	it('tolerates an unterminated final record', () => {
		const records = parseRis('TY  - BOOK\nTI  - No ER line\n');
		expect(records).toHaveLength(1);
		expect(records[0]?.tags.TI).toEqual(['No ER line']);
	});
});

describe('ris mapping', () => {
	it('maps tags onto ReferenceInput columns and extra', () => {
		const records = parseRis(RIS_FIXTURE);
		const input = recordToReferenceInput(recordAt(records, 0), 'ris-smith-2020');
		expect(input.entryType).toBe('article');
		expect(input.title).toBe('A RIS study of Pergamum');
		expect(input.authors).toEqual(['Smith, John', 'de la Cruz, Maria']);
		expect(input.year).toBe(2020);
		expect(input.pages).toBe('100-110');
		expect(input.keywords).toBe('dna, pergamon');
		expect(input.abstract).toBe('First line of the abstract. Second line of the abstract.');
		expect(input.extra).toEqual({ ST: 'Studies in Testing' });
		const book = recordToReferenceInput(recordAt(records, 1), 'ris-book');
		expect(book.entryType).toBe('book');
		expect(book.extra?.CY).toBe('New York');
	});

	it('round-trips a ReferenceInput through record <-> mapping', () => {
		const records = parseRis(RIS_FIXTURE);
		const input = recordToReferenceInput(recordAt(records, 0), 'ris-smith-2020');
		const back = referenceInputToRecord(input);
		expect(back.tags.TY).toEqual(['JOUR']);
		expect(back.tags.AU).toEqual(['Smith, John', 'de la Cruz, Maria']);
		expect(back.tags.SP).toEqual(['100']);
		expect(back.tags.EP).toEqual(['110']);
		expect(back.tags.ST).toEqual(['Studies in Testing']);
	});
});

describe('serializeRis', () => {
	it('is deterministic and round-trips structurally', () => {
		const first = parseRis(RIS_FIXTURE);
		const once = serializeRis(first);
		const second = parseRis(once);
		const twice = serializeRis(second);
		expect(twice).toBe(once);
		expect(second).toEqual(first);
	});
});
