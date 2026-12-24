/**
 * Hand-rolled BibTeX parser (Pergamum Phase 2; plan-allowed fallback).
 *
 * Why hand-rolled: no maintained permissive-licensed npm package does both
 * typed parsing AND lossless BibTeX serialization. @citation-js/plugin-bibtex
 * and @citestyle/* round-trip through CSL-JSON (dropping comments, @string
 * macros, custom fields, entry-key style); @retorquere/bibtex-parser 16.0.1
 * (Better BibTeX's parser) is parse-only; older packages are stale/untyped.
 *
 * The parse/serialize boundary is kept swappable: a high-fidelity parser
 * could replace parseBibtex() without touching the serializer or mapping
 * layer (documented escape hatch if the fixture suite reveals parse gaps).
 *
 * "Lossless" contract (tested in bibtex.test.ts): ENTRY-LEVEL fidelity —
 * entry type, citation key, and every field value (unknown fields survive
 * via the caller's extra map) are unchanged across parse -> serialize ->
 * parse. Byte-level fidelity (comments, @string macros, original whitespace
 * and quoting) is NOT preserved by design: @string references are resolved
 * at parse time and values are re-emitted braced.
 *
 * Grammar subset per https://www.bibtex.org/Format/ : entries
 * @type{key, field = value, ...}, @string/@preamble/@comment directives,
 * brace/quoted/numeric values, # concatenation, % comments to end of line,
 * escaped characters passed through verbatim. Legacy @type(...) delimiters
 * are accepted too.
 */

export interface BibEntry {
	/** Entry type, lowercased (article, book, inproceedings, ...). */
	type: string;
	/** Citation key as written (not trimmed of intentional braces). */
	key: string;
	/** Lowercased field names; values delimiters-stripped, concatenated and @string-resolved. */
	fields: Record<string, string>;
}

export interface ParseResult {
	entries: BibEntry[];
	/** @string definitions (lowercased names, resolved values). */
	strings: Record<string, string>;
}

export function parseBibtex(input: string): ParseResult {
	const strings: Record<string, string> = {};
	const entries: BibEntry[] = [];
	let i = 0;
	const n = input.length;

	const peek = (): string => (i < n ? input.charAt(i) : '');
	const isWs = (c: string): boolean => c !== '' && /\s/.test(c);

	const skipTrivia = (): void => {
		for (;;) {
			while (i < n && isWs(input.charAt(i))) i++;
			if (input.charAt(i) === '%') {
				while (i < n && input.charAt(i) !== '\n') i++;
				continue;
			}
			return;
		}
	};

	const readIdentifier = (chars: RegExp): string => {
		let out = '';
		while (i < n && chars.test(input.charAt(i))) {
			out += input.charAt(i);
			i++;
		}
		return out;
	};

	/** One concatenation part: {...}, "...", number, or @string name. */
	const parseValuePart = (): string => {
		skipTrivia();
		const ch = peek();
		if (ch === '{' || ch === '(') {
			const close = ch === '{' ? '}' : ')';
			i++;
			let depth = 1;
			let out = '';
			while (i < n) {
				const c = input.charAt(i);
				if (c === '\\') {
					out += c + (input.charAt(i + 1) ?? '');
					i += 2;
					continue;
				}
				if (c === '{') depth++;
				else if (c === '}' || (close === ')' && c === ')')) {
					depth--;
					if (depth === 0) {
						i++;
						break;
					}
				}
				out += c;
				i++;
			}
			return out;
		}
		if (ch === '"') {
			i++;
			let out = '';
			while (i < n) {
				const c = input.charAt(i);
				if (c === '\\') {
					out += c + (input.charAt(i + 1) ?? '');
					i += 2;
					continue;
				}
				if (c === '"') {
					i++;
					break;
				}
				out += c;
				i++;
			}
			return out;
		}
		if (/[0-9]/.test(ch)) return readIdentifier(/[0-9]/);
		if (/[a-zA-Z]/.test(ch)) {
			const name = readIdentifier(/[a-zA-Z0-9_:-]/);
			// @string resolution; unknown identifiers pass through verbatim.
			return strings[name.toLowerCase()] ?? name;
		}
		return '';
	};

	const parseValue = (): string => {
		let value = parseValuePart();
		for (;;) {
			skipTrivia();
			if (peek() !== '#') break;
			i++;
			value += parseValuePart();
		}
		return value;
	};

	const parseDirective = (name: string): void => {
		skipTrivia();
		const open = peek();
		if (open !== '{' && open !== '(') return;
		const close = open === '{' ? '}' : ')';
		i++;
		if (name === 'string') {
			const sname = readIdentifier(/[a-zA-Z0-9_-]/).toLowerCase();
			skipTrivia();
			if (peek() === '=') {
				i++;
				strings[sname] = parseValue();
			}
		} else {
			// preamble / comment: consume and discard the value.
			parseValue();
		}
		skipTrivia();
		if (peek() === close) i++;
	};

	const parseEntryBody = (type: string): BibEntry | null => {
		skipTrivia();
		const open = peek();
		if (open !== '{' && open !== '(') return null;
		const close = open === '{' ? '}' : ')';
		i++;
		skipTrivia();
		let key = '';
		while (i < n && peek() !== ',' && peek() !== close && !isWs(peek())) {
			key += input.charAt(i);
			i++;
		}
		const fields: Record<string, string> = {};
		for (;;) {
			skipTrivia();
			const ch = peek();
			if (ch === '' || ch === close) {
				if (ch === close) i++;
				break;
			}
			if (ch === ',') {
				i++;
				continue;
			}
			// Field names keep their original case (custom-field fidelity);
			// matching is case-insensitive at the mapping layer.
			const fname = readIdentifier(/[a-zA-Z]/);
			if (!fname) {
				i++; // skip malformed character
				continue;
			}
			skipTrivia();
			if (peek() !== '=') continue; // malformed field; keep scanning
			i++;
			fields[fname] = parseValue();
			skipTrivia();
			if (peek() === ',') i++;
		}
		return { type, key, fields };
	};

	for (;;) {
		skipTrivia();
		if (i >= n) break;
		if (peek() !== '@') {
			i++; // stray text between entries
			continue;
		}
		i++; // '@'
		const name = readIdentifier(/[a-zA-Z]/).toLowerCase();
		if (name === 'string' || name === 'preamble' || name === 'comment') {
			parseDirective(name);
		} else {
			const entry = parseEntryBody(name);
			if (entry) entries.push(entry);
		}
	}

	return { entries, strings };
}
