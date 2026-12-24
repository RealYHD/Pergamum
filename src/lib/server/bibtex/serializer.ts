/**
 * BibTeX serializer — the export half of the hand-rolled codec.
 *
 * Deterministic and well-formed by construction: known fields emit in a
 * stable order, unknown (extra) fields alphabetically, values re-emitted
 * braced. Values are brace-balanced on output (stray closers escaped,
 * missing closers appended) so user-supplied values can never corrupt the
 * file. Round-trip contract (entry-level) is tested in bibtex.test.ts.
 */
import type { BibEntry } from './parser.js';

/** Stable emission order for the fields Pergamum stores explicitly. */
const FIELD_ORDER = [
	'title',
	'author',
	'journal',
	'booktitle',
	'year',
	'date',
	'volume',
	'number',
	'pages',
	'edition',
	'publisher',
	'school',
	'institution',
	'series',
	'doi',
	'url',
	'isbn',
	'issn',
	'abstract',
	'keywords',
	'language',
	'month',
	'note'
] as const;

/**
 * Make a value safe inside emitted braces: escape closers at depth 0 and
 * append any missing closers. Values that came from the parser are already
 * balanced, so this only normalizes hand-supplied data.
 */
export function sanitizeValue(value: string): string {
	let depth = 0;
	let out = '';
	for (let i = 0; i < value.length; i++) {
		const c = value.charAt(i);
		if (c === '\\') {
			out += c + (value.charAt(i + 1) ?? '');
			i++;
			continue;
		}
		if (c === '{') {
			depth++;
			out += c;
		} else if (c === '}') {
			if (depth === 0) out += '\\}';
			else {
				depth--;
				out += c;
			}
		} else {
			out += c;
		}
	}
	if (depth > 0) out += '}'.repeat(depth);
	return out;
}

export function serializeBibtex(entries: BibEntry[]): string {
	const blocks: string[] = [];
	for (const entry of entries) {
		const lines: string[] = [`@${entry.type}{${entry.key},`];
		const names = Object.keys(entry.fields);
		const ordered = [
			...FIELD_ORDER.filter((field) => names.includes(field)),
			...names.filter((field) => !(FIELD_ORDER as readonly string[]).includes(field)).sort()
		];
		for (const field of ordered) {
			lines.push(`  ${field} = {${sanitizeValue(entry.fields[field] ?? '')}},`);
		}
		lines.push('}');
		blocks.push(lines.join('\n'));
	}
	// Entries separated by a blank line (JabRef convention); trailing newline.
	return `${blocks.join('\n\n')}\n`;
}
