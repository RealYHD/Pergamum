/**
 * Reference service — CRUD + FTS search + tag assignment.
 * Every mutation records a change_log row (D7).
 */
import { and, asc, eq, exists, inArray, sql, type InferSelectModel } from 'drizzle-orm';
import { db } from '../db.js';
import { reference, referenceTag, tag } from '../db/schema.js';
import { recordChange } from '../db/changelog.js';

export class TagNotInLibraryError extends Error {
	constructor() {
		super('tag not found in library');
		this.name = 'TagNotInLibraryError';
	}
}

export interface ReferenceInput {
	citationKey: string;
	entryType?: string;
	title?: string | null;
	authors?: string[];
	year?: number | null;
	date?: string | null;
	journal?: string | null;
	booktitle?: string | null;
	publisher?: string | null;
	volume?: string | null;
	issue?: string | null;
	pages?: string | null;
	edition?: string | null;
	doi?: string | null;
	url?: string | null;
	isbn?: string | null;
	issn?: string | null;
	abstract?: string | null;
	keywords?: string | null;
	language?: string | null;
	extra?: Record<string, string>;
	/** Replace the reference's tag assignment (tag ids, all in-library). */
	tagIds?: string[];
}

export interface ListOptions {
	search?: string;
	tagIds?: string[];
	collectionId?: string;
	limit?: number;
	offset?: number;
}

export async function createReference(libraryId: string, input: ReferenceInput) {
	const [row] = await db
		.insert(reference)
		.values({
			libraryId,
			citationKey: input.citationKey,
			entryType: input.entryType ?? 'misc',
			title: input.title ?? null,
			authors: input.authors ?? [],
			year: input.year ?? null,
			date: input.date ?? null,
			journal: input.journal ?? null,
			booktitle: input.booktitle ?? null,
			publisher: input.publisher ?? null,
			volume: input.volume ?? null,
			issue: input.issue ?? null,
			pages: input.pages ?? null,
			edition: input.edition ?? null,
			doi: input.doi ?? null,
			url: input.url ?? null,
			isbn: input.isbn ?? null,
			issn: input.issn ?? null,
			abstract: input.abstract ?? null,
			keywords: input.keywords ?? null,
			language: input.language ?? null,
			extra: input.extra ?? {}
		})
		.returning();
	if (!row) throw new Error('reference insert returned no row');
	if (input.tagIds?.length) await setReferenceTags(libraryId, row.id, input.tagIds);
	await recordChange(db, {
		libraryId,
		entityType: 'reference',
		entityId: row.id,
		op: 'create',
		payload: row
	});
	return row;
}

/**
 * Search matches "everything" on a reference: the generated FTS vector
 * (all scalar fields + authors), plus query-side EXISTS clauses for the
 * joined tables a generated column cannot reach — tags, collections,
 * annotation text, attachment filenames — and the `extra` jsonb bag.
 * Related-table and free-text matches use case-insensitive substring
 * (ILIKE) so partial names/identifiers hit; the vector uses stemming.
 */
function searchCondition(search: string) {
	const q = search.trim();
	const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
	return sql`(
		${reference.searchVector} @@ plainto_tsquery('english', ${q})
		OR ${sql.join(
			[
				sql`coalesce(${reference.authors}::text, ' ') ilike ${like} escape '\\'`,
				sql`${reference.journal} ilike ${like} escape '\\'`,
				sql`${reference.booktitle} ilike ${like} escape '\\'`,
				sql`${reference.publisher} ilike ${like} escape '\\'`,
				sql`${reference.entryType} ilike ${like} escape '\\'`,
				sql`${reference.doi} ilike ${like} escape '\\'`,
				sql`${reference.isbn} ilike ${like} escape '\\'`,
				sql`${reference.issn} ilike ${like} escape '\\'`,
				sql`${reference.url} ilike ${like} escape '\\'`,
				sql`${reference.language} ilike ${like} escape '\\'`,
				sql`${reference.date} ilike ${like} escape '\\'`,
				sql`${reference.volume} ilike ${like} escape '\\'`,
				sql`${reference.issue} ilike ${like} escape '\\'`,
				sql`${reference.pages} ilike ${like} escape '\\'`,
				sql`${reference.year}::text ilike ${like} escape '\\'`,
				sql`exists (select 1 from jsonb_each_text(${reference.extra}) e where e.value ilike ${like} escape '\\')`,
				sql`exists (select 1 from reference_tag rt join tag t on t.id = rt.tag_id where rt.reference_id = ${reference.id} and t.name ilike ${like} escape '\\')`,
				sql`exists (select 1 from collection_reference cr join collection c on c.id = cr.collection_id where cr.reference_id = ${reference.id} and c.name ilike ${like} escape '\\')`,
				sql`exists (select 1 from annotation a join attachment at on at.id = a.attachment_id where at.reference_id = ${reference.id} and (a.excerpt ilike ${like} escape '\\' or a.comment ilike ${like} escape '\\'))`,
				sql`exists (select 1 from attachment at where at.reference_id = ${reference.id} and at.filename ilike ${like} escape '\\')`
			],
			sql` or `
		)}
	)`;
}

export async function listReferences(libraryId: string, opts: ListOptions = {}) {
	// Clamp so a caller can never request an unbounded scan or a negative page.
	const rawLimit = opts.limit;
	const limit = Math.min(
		Math.max(Number.isFinite(rawLimit) ? Math.trunc(rawLimit as number) : 50, 1),
		200
	);
	const rawOffset = opts.offset;
	const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset as number), 0) : 0;
	const conditions = [eq(reference.libraryId, libraryId)];
	if (opts.search?.trim()) {
		conditions.push(searchCondition(opts.search));
	}
	if (opts.collectionId) {
		conditions.push(
			exists(
				sql`select 1 from collection_reference cr where cr.reference_id = ${reference.id} and cr.collection_id = ${opts.collectionId}`
			)
		);
	}
	if (opts.tagIds?.length) {
		conditions.push(
			exists(
				sql`select 1 from reference_tag rt where rt.reference_id = ${reference.id} and rt.tag_id in (${sql.join(
					opts.tagIds.map((id) => sql`${id}`),
					sql`, `
				)})`
			)
		);
	}
	const rows = await db
		.select()
		.from(reference)
		.where(and(...conditions))
		.orderBy(asc(reference.citationKey))
		.limit(limit)
		.offset(offset);
	const [{ count }] = await db
		.select({ count: sql`count(*)::int` })
		.from(reference)
		.where(and(...conditions));
	const tagRows =
		rows.length === 0
			? []
			: await db
					.select({ referenceId: referenceTag.referenceId, tag })
					.from(referenceTag)
					.innerJoin(tag, eq(referenceTag.tagId, tag.id))
					.where(
						inArray(
							referenceTag.referenceId,
							rows.map((r) => r.id)
						)
					);
	const withTags = rows.map((r) => ({
		...r,
		tags: tagRows.filter((t) => t.referenceId === r.id).map((t) => t.tag)
	}));
	return { rows: withTags, count: Number(count ?? 0) };
}

export async function getReference(libraryId: string, id: string) {
	const [row] = await db
		.select()
		.from(reference)
		.where(and(eq(reference.id, id), eq(reference.libraryId, libraryId)));
	if (!row) return null;
	const tags = await db
		.select({ id: tag.id, name: tag.name, color: tag.color })
		.from(referenceTag)
		.innerJoin(tag, eq(referenceTag.tagId, tag.id))
		.where(eq(referenceTag.referenceId, id));
	return { ...row, tags };
}

export async function updateReference(
	libraryId: string,
	id: string,
	patch: Partial<ReferenceInput>
) {
	const updates: Record<string, unknown> = {};
	const fields = [
		'citationKey',
		'entryType',
		'title',
		'authors',
		'year',
		'date',
		'journal',
		'booktitle',
		'publisher',
		'volume',
		'issue',
		'pages',
		'edition',
		'doi',
		'url',
		'isbn',
		'issn',
		'abstract',
		'keywords',
		'language',
		'extra'
	] as const;
	for (const field of fields) {
		if (field in patch && patch[field] !== undefined) {
			updates[field] = patch[field];
		}
	}
	let row: InferSelectModel<typeof reference> | null;
	if (Object.keys(updates).length > 0) {
		[row] = await db
			.update(reference)
			.set(updates)
			.where(and(eq(reference.id, id), eq(reference.libraryId, libraryId)))
			.returning();
	} else {
		[row] = await db
			.select()
			.from(reference)
			.where(and(eq(reference.id, id), eq(reference.libraryId, libraryId)));
	}
	if (!row) return null;
	if (patch.tagIds) await setReferenceTags(libraryId, id, patch.tagIds);
	await recordChange(db, {
		libraryId,
		entityType: 'reference',
		entityId: id,
		op: 'update',
		payload: row
	});
	return row;
}

export async function deleteReference(libraryId: string, id: string) {
	const [row] = await db
		.delete(reference)
		.where(and(eq(reference.id, id), eq(reference.libraryId, libraryId)))
		.returning({ id: reference.id });
	if (!row) return false;
	await recordChange(db, {
		libraryId,
		entityType: 'reference',
		entityId: id,
		op: 'delete',
		payload: null
	});
	return true;
}

/** Replace tag assignment; all ids must exist in the library. */
export async function setReferenceTags(libraryId: string, referenceId: string, tagIds: string[]) {
	await db.transaction(async (tx) => {
		await tx.delete(referenceTag).where(eq(referenceTag.referenceId, referenceId));
		if (tagIds.length > 0) {
			const found = await tx
				.select({ id: tag.id })
				.from(tag)
				.where(and(eq(tag.libraryId, libraryId), inArray(tag.id, tagIds)));
			if (found.length !== tagIds.length) throw new TagNotInLibraryError();
			await tx.insert(referenceTag).values(tagIds.map((tagId) => ({ referenceId, tagId })));
		}
	});
}
