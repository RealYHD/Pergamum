/**
 * arXiv Atom client + pure mapper (Phase 2 lookup).
 *
 * arXiv ToU: at most one request per 3 seconds, single connection (documented
 * in the API user manual). The Atom feed is parsed with targeted regexes —
 * the shape is stable and adding an XML dependency for one endpoint is not
 * worth it; zero <entry> elements means "not found".
 */
import type { ReferenceInput } from '../services/references.js';

function decodeEntities(value: string): string {
	return value
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)))
		.replace(/&amp;/g, '&');
}

export function arxivAtomToDraft(xml: string, id: string): Partial<ReferenceInput> {
	const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
	if (!entryMatch) throw new Error('not found');
	const entry = entryMatch[1] ?? '';
	const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim() ?? '';
	const summary = entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1]?.trim() ?? '';
	const published = entry.match(/<published>([\s\S]*?)<\/published>/)?.[1]?.trim() ?? '';
	const authors: string[] = [];
	const authorRe = /<author>\s*<name>([\s\S]*?)<\/name>/g;
	let authorMatch: RegExpExecArray | null;
	while ((authorMatch = authorRe.exec(entry)) !== null) {
		authors.push(decodeEntities(authorMatch[1]?.trim() ?? ''));
	}
	const journalRef = decodeEntities(
		entry.match(/<arxiv:journal_ref>([\s\S]*?)<\/arxiv:journal_ref>/)?.[1]?.trim() ?? ''
	);
	const doi = entry.match(/<arxiv:doi>([\s\S]*?)<\/arxiv:doi>/)?.[1]?.trim() ?? '';
	const draft: Partial<ReferenceInput> = {};
	if (title) draft.title = decodeEntities(title);
	if (authors.length) draft.authors = authors;
	if (published) draft.year = Number(published.slice(0, 4));
	if (summary) draft.abstract = decodeEntities(summary);
	if (doi) draft.doi = doi;
	const extra: Record<string, string> = { arxivId: id };
	if (journalRef) {
		draft.journal = journalRef;
		draft.entryType = 'article';
		extra.journalRef = journalRef;
	} else {
		draft.entryType = 'misc';
	}
	draft.extra = extra;
	return draft;
}

export async function fetchArxiv(id: string): Promise<Partial<ReferenceInput>> {
	const url = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`;
	const res = await fetch(url);
	if (!res.ok) throw new Error(`arxiv ${res.status}`);
	const text = await res.text();
	return arxivAtomToDraft(text, id);
}
