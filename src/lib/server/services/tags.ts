/**
 * Tag service — CRUD. Names are unique per library (unique violation →
 * routes map Postgres 23505 to 409).
 */
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db.js';
import { tag } from '../db/schema.js';
import { recordChange } from '../db/changelog.js';

export interface TagInput {
	name: string;
	color?: string | null;
}

export async function createTag(libraryId: string, input: TagInput) {
	const [row] = await db
		.insert(tag)
		.values({ libraryId, name: input.name, color: input.color ?? null })
		.returning();
	if (!row) throw new Error('tag insert returned no row');
	await recordChange(db, {
		libraryId,
		entityType: 'tag',
		entityId: row.id,
		op: 'create',
		payload: row
	});
	return row;
}

export async function listTags(libraryId: string) {
	return db.select().from(tag).where(eq(tag.libraryId, libraryId)).orderBy(asc(tag.name));
}

export async function updateTag(libraryId: string, id: string, patch: Partial<TagInput>) {
	const updates: Record<string, unknown> = {};
	if (patch.name !== undefined) updates.name = patch.name;
	if (patch.color !== undefined) updates.color = patch.color;
	const [row] = await db
		.update(tag)
		.set(updates)
		.where(and(eq(tag.id, id), eq(tag.libraryId, libraryId)))
		.returning();
	if (!row) return null;
	await recordChange(db, {
		libraryId,
		entityType: 'tag',
		entityId: id,
		op: 'update',
		payload: row
	});
	return row;
}

export async function deleteTag(libraryId: string, id: string) {
	const [row] = await db
		.delete(tag)
		.where(and(eq(tag.id, id), eq(tag.libraryId, libraryId)))
		.returning({ id: tag.id });
	if (!row) return false;
	await recordChange(db, {
		libraryId,
		entityType: 'tag',
		entityId: id,
		op: 'delete',
		payload: null
	});
	return true;
}
