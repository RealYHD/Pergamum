/**
 * Hand-rolled RIS parser (Pergamum Phase 2).
 *
 * RIS is a trivial fixed-width tagged format; no maintained npm library does
 * a lossless round-trip either (@citation-js/plugin-ris and @citestyle/ris
 * route through CSL-JSON, dropping unknown tags), so Pergamum keeps its own
 * ~100-line codec with the same entry-level round-trip contract as BibTeX.
 *
 * Grammar (RIS tag spec, corroborated by citation-js/plugin-ris source):
 * tag lines match /^[A-Z][A-Z0-9]{2}-\s?/ with the value after '  - ';
 * 'TY  -' starts a record, 'ER  - ' terminates it; non-matching lines are
 * continuation lines appended to the previous tag's value (space-joined);
 * CRLF and LF are both tolerated.
 */

export interface RisRecord {
	/** Tag name (2 chars) -> values; repeatable tags keep every occurrence. */
	tags: Record<string, string[]>;
}

const TAG_LINE = /^([A-Z][A-Z0-9])\s{2}-\s?(.*)$/;

export function parseRis(input: string): RisRecord[] {
	const records: RisRecord[] = [];
	let current: Record<string, string[]> | null = null;
	let lastTag: string | null = null;

	for (const rawLine of input.split(/\r?\n/)) {
		const match = TAG_LINE.exec(rawLine);
		if (match) {
			const tag = match[1] ?? '';
			const value = match[2] ?? '';
			if (tag === 'TY') {
				// Tolerate an unterminated predecessor record.
				if (current && Object.keys(current).length > 0) records.push({ tags: current });
				current = { TY: [value] };
				lastTag = 'TY';
				continue;
			}
			if (!current) {
				lastTag = null;
				continue;
			}
			if (tag === 'ER') {
				records.push({ tags: current });
				current = null;
				lastTag = null;
				continue;
			}
			(current[tag] ??= []).push(value);
			lastTag = tag;
			continue;
		}
		// Continuation line: belongs to the previous tag.
		if (current && lastTag !== null && rawLine.trim() !== '') {
			const values = current[lastTag];
			if (values && values.length > 0) {
				values[values.length - 1] += ` ${rawLine.trim()}`;
			}
		}
	}
	if (current && Object.keys(current).length > 0) records.push({ tags: current });
	return records;
}
