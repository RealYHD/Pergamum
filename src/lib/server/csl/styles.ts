/**
 * Bundled CSL styles (and the en-US locale) live next to this module.
 * Style sources and licenses: see styles/README.md.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const STYLES_DIR = join(import.meta.dirname, 'styles');

export interface StyleSummary {
	id: string;
	title: string;
}

const STYLE_ID = /^[a-z0-9-]+$/;

export function listStyles(): StyleSummary[] {
	return readdirSync(STYLES_DIR)
		.filter((file) => file.endsWith('.csl'))
		.map((file) => {
			const xml = readFileSync(join(STYLES_DIR, file), 'utf8');
			const title = xml.match(/<title[^>]*>([^<]+)<\/title>/);
			return { id: file.replace(/\.csl$/, ''), title: title?.[1] ?? file };
		})
		.sort((a, b) => a.id.localeCompare(b.id));
}

export function readStyle(id: string): string | null {
	if (!STYLE_ID.test(id)) return null;
	try {
		return readFileSync(join(STYLES_DIR, `${id}.csl`), 'utf8');
	} catch {
		return null;
	}
}

/** Styles whose in-text citation renders as raised superscript numerals. */
const SUPERSCRIPT_STYLES = new Set(['nature']);

export function styleUsesSuperscript(id: string): boolean {
	return SUPERSCRIPT_STYLES.has(id);
}
