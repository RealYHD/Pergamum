/**
 * Import/export service — BibTeX and RIS interchange over the reference
 * services. Import is tolerant per entry (a bad citation key is reported,
 * not fatal); RIS records carry no keys, so one is generated from the first
 * author's family name + year, with numeric suffixes on collision.
 */
import type { InferSelectModel } from 'drizzle-orm';
import { parseBibtex } from '../bibtex/parser.js';
import { serializeBibtex } from '../bibtex/serializer.js';
import { entryToReferenceInput, referenceInputToEntry } from '../bibtex/mapping.js';
import { parseRis } from '../ris/parser.js';
import { serializeRis } from '../ris/serializer.js';
import { recordToReferenceInput, referenceInputToRecord } from '../ris/mapping.js';
import { reference } from '../db/schema.js';
import { isUniqueViolation } from '../api-guard.js';
import { createReference, listReferences, type ReferenceInput } from './references.js';

type ReferenceRow = InferSelectModel<typeof reference>;

export type InterchangeFormat = 'bibtex' | 'ris';

export function parseFormat(value: string | null): InterchangeFormat | null {
	return value === 'bibtex' || value === 'ris' ? value : null;
}

export interface ImportReport {
	imported: number;
	skipped: Array<{ hint: string; reason: string }>;
}

/** RIS carries no citation key: slug the first author's family name + year. */
export function generatedKey(
	authors: string[] | undefined,
	year: number | null | undefined
): string {
	const first = authors?.[0] ?? '';
	const family = first.includes(',')
		? (first.split(',')[0] ?? '')
		: (first.split(/\s+/).pop() ?? '');
	const slug = family.toLowerCase().replace(/[^a-z0-9]/g, '');
	return `${slug || 'ris'}${year ?? ''}`;
}

async function createWithUniqueKey(
	libraryId: string,
	input: ReferenceInput,
	baseKey: string,
	allowSuffix: boolean
): Promise<boolean> {
	// Generated keys (RIS) may take a numeric suffix on collision; explicit
	// BibTeX keys must not be silently renamed — a collision is a skip.
	const maxAttempts = allowSuffix ? 5 : 1;
	for (let attempt = 0; attempt < maxAttempts; attempt++) {
		const candidate = attempt === 0 ? baseKey : `${baseKey}-${attempt + 1}`;
		try {
			await createReference(libraryId, { ...input, citationKey: candidate });
			return true;
		} catch (error) {
			if (!isUniqueViolation(error)) throw error;
		}
	}
	return false;
}

export async function importText(
	libraryId: string,
	format: InterchangeFormat,
	text: string
): Promise<ImportReport> {
	const report: ImportReport = { imported: 0, skipped: [] };
	if (format === 'bibtex') {
		const { entries } = parseBibtex(text);
		for (const entry of entries) {
			if (entry.key === '') {
				report.skipped.push({ reason: 'entry has no citation key', hint: entry.type });
				continue;
			}
			const ok = await createWithUniqueKey(
				libraryId,
				entryToReferenceInput(entry),
				entry.key,
				false
			);
			if (ok) report.imported++;
			else report.skipped.push({ reason: 'citation key collision', hint: entry.key });
		}
		return report;
	}
	const records = parseRis(text);
	for (const record of records) {
		const draft = recordToReferenceInput(record, 'pending');
		const ok = await createWithUniqueKey(
			libraryId,
			draft,
			generatedKey(draft.authors, draft.year),
			true
		);
		if (ok) report.imported++;
		else report.skipped.push({ reason: 'citation key collision', hint: draft.citationKey });
	}
	return report;
}

function rowToInput(row: ReferenceRow): ReferenceInput {
	return {
		citationKey: row.citationKey,
		entryType: row.entryType ?? undefined,
		title: row.title,
		authors: row.authors,
		year: row.year,
		date: row.date,
		journal: row.journal,
		booktitle: row.booktitle,
		publisher: row.publisher,
		volume: row.volume,
		issue: row.issue,
		pages: row.pages,
		edition: row.edition,
		doi: row.doi,
		url: row.url,
		isbn: row.isbn,
		issn: row.issn,
		abstract: row.abstract,
		keywords: row.keywords,
		language: row.language,
		extra: row.extra ?? {}
	};
}

/** Export the whole library; UI-level filtering arrives with the library view. */
export async function exportText(libraryId: string, format: InterchangeFormat): Promise<string> {
	const { rows } = await listReferences(libraryId, { limit: 10000 });
	const inputs = rows.map(rowToInput);
	if (format === 'bibtex') return serializeBibtex(inputs.map(referenceInputToEntry));
	return serializeRis(inputs.map(referenceInputToRecord));
}
