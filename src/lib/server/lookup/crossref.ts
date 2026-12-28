/**
 * Crossref REST client + pure mapper (Phase 2 lookup).
 *
 * The works endpoint's `message` object is Crossref's own schema, NOT
 * CSL-JSON (content negotiation's csl+json is mislabeled — verified), so
 * the mapping here is hand-written. Polite-pool etiquette: mailto param +
 * descriptive User-Agent; the contact address comes from
 * PERGAMUM_CONTACT_EMAIL (route layer) and is omitted entirely when
 * unconfigured — never a fabricated placeholder address.
 */
import type { ReferenceInput } from '../services/references.js';

const TYPE_MAP: Record<string, string> = {
	'journal-article': 'article',
	book: 'book',
	'proceedings-article': 'inproceedings',
	report: 'techreport',
	dissertation: 'phdthesis'
};

function stripJats(value: string): string {
	return value.replace(/<\/?jats:[^>]*>/g, '');
}

export function crossrefMessageToDraft(message: unknown): Partial<ReferenceInput> {
	const m = (message ?? {}) as Record<string, unknown>;
	const draft: Partial<ReferenceInput> = {};
	const titles = Array.isArray(m.title) ? m.title : [];
	if (titles.length) draft.title = String(titles[0] ?? '');
	const container = Array.isArray(m['container-title']) ? m['container-title'] : [];
	if (container.length) draft.journal = String(container[0] ?? '');
	draft.entryType = TYPE_MAP[String(m.type)] ?? 'misc';
	const authors = Array.isArray(m.author) ? m.author : [];
	const str = (v: unknown): string => (typeof v === 'string' ? v : '');
	const auths = authors.map((a: unknown) => {
		const o = (a ?? {}) as Record<string, unknown>;
		if (typeof o.name === 'string') return o.name;
		const given = str(o.given);
		const family = str(o.family);
		return [given, family].filter(Boolean).join(' ');
	});
	if (auths.length) draft.authors = auths;
	const issued = m.issued as Record<string, unknown> | undefined;
	const parts = issued && Array.isArray(issued['date-parts']) ? issued['date-parts'] : [];
	const first = Array.isArray(parts[0]) ? parts[0] : [];
	if (first.length && typeof first[0] === 'number') draft.year = first[0];
	if (typeof m.page === 'string') draft.pages = m.page;
	if (typeof m.volume === 'string') draft.volume = m.volume;
	if (typeof m.issue === 'string') draft.issue = m.issue;
	if (typeof m.publisher === 'string') draft.publisher = m.publisher;
	const isbn = Array.isArray(m.ISBN) ? m.ISBN : [];
	if (isbn.length) draft.isbn = String(isbn[0] ?? '');
	if (typeof m.DOI === 'string') draft.doi = m.DOI;
	if (typeof m.URL === 'string') draft.url = m.URL;
	if (typeof m.abstract === 'string') draft.abstract = stripJats(m.abstract);
	const subject = Array.isArray(m.subject) ? m.subject : [];
	if (subject.length) draft.keywords = subject.map(String).join(', ');
	return draft;
}

export async function fetchCrossref(
	doi: string,
	contact?: string
): Promise<Partial<ReferenceInput>> {
	const mailto = (contact ?? '').trim();
	const query = mailto ? `?mailto=${encodeURIComponent(mailto)}` : '';
	const url = `https://api.crossref.org/works/${encodeURIComponent(doi)}${query}`;
	const res = await fetch(url, {
		headers: {
			'User-Agent': mailto
				? `Pergamum/1.0 (mailto:${mailto})`
				: 'Pergamum/1.0'
		}
	});
	if (!res.ok) throw new Error(`crossref ${res.status}`);
	const json = (await res.json()) as { message: unknown };
	return crossrefMessageToDraft(json?.message);
}
