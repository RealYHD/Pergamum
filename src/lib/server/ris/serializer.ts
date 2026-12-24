/**
 * RIS serializer — deterministic tag order, single-line values, 'ER  - '
 * terminator per record, blank line between records. Round-trip contract
 * (entry-level) is tested in ris.test.ts.
 */
import type { RisRecord } from './parser.js';

/** Stable emission order; unknown tags append alphabetically. */
const TAG_ORDER = [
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
] as const;

const oneLine = (value: string): string => value.replace(/\s+/g, ' ').trim();

export function serializeRis(records: RisRecord[]): string {
	const blocks: string[] = [];
	for (const record of records) {
		const lines: string[] = [];
		const names = Object.keys(record.tags);
		const ordered = [
			...TAG_ORDER.filter((tag) => names.includes(tag)),
			...names.filter((tag) => !(TAG_ORDER as readonly string[]).includes(tag)).sort()
		];
		for (const tag of ordered) {
			for (const value of record.tags[tag] ?? []) {
				lines.push(`${tag}  - ${oneLine(value)}`);
			}
		}
		lines.push('ER  - ');
		blocks.push(lines.join('\n'));
	}
	return `${blocks.join('\n\n')}\n`;
}
