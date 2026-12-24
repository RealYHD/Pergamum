/**
 * Collection service — tree CRUD + reference membership.
 * Deleting a collection cascades to its subtree and memberships (FK).
 */
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db.js';
import { collection, collectionReference, reference } from '../db/schema.js';
import { recordChange } from '../db/changelog.js';

export class CollectionNotFoundError extends Error {
	constructor() {
		super('collection not found');
		this.name = 'CollectionNotFoundError';
	}
}

export interface CollectionInput {
	name: string;
	parentId?: string | null;
	position?: number;
}

async function assertParentInLibrary(libraryId: string, parentId: string) {
	const [parent] = await db
		.select({ id: collection.id })
		.from(collection)
		.where(and(eq(collection.id, parentId), eq(collection.libraryId, libraryId)));
	if (!parent) throw new CollectionNotFoundError();
}

export async function createCollection(libraryId: string, input: CollectionInput) {
	if (input.parentId) await assertParentInLibrary(libraryId, input.parentId);
	const [row] = await db
		.insert(collection)
		.values({
			libraryId,
			name: input.name,
			parentId: input.parentId ?? null,
			position: input.position ?? 0
		})
		.returning();
	if (!row) throw new Error('collection insert returned no row');
	await recordChange(db, {
		libraryId,
		entityType: 'collection',
		entityId: row.id,
		op: 'create',
		payload: row
	});
	return row;
}

export async function listCollections(libraryId: string) {
	return db
		.select()
		.from(collection)
		.where(eq(collection.libraryId, libraryId))
		.orderBy(asc(collection.position), asc(collection.name));
}

export async function getCollection(libraryId: string, id: string) {
	const [row] = await db
		.select()
		.from(collection)
		.where(and(eq(collection.id, id), eq(collection.libraryId, libraryId)));
	return row ?? null;
}

export async function updateCollection(
	libraryId: string,
	id: string,
	patch: Partial<CollectionInput>
) {
	if (patch.parentId === id) throw new Error('collection cannot be its own parent');
	if (patch.parentId) await assertParentInLibrary(libraryId, patch.parentId);
	// NOTE: deep ancestor cycles are not checked (single-user API; self-parent
	// is the realistic accidental case). Revisit if nesting gets heavy.
	const updates: Record<string, unknown> = {};
	if (patch.name !== undefined) updates.name = patch.name;
	if (patch.parentId !== undefined) updates.parentId = patch.parentId;
	if (patch.position !== undefined) updates.position = patch.position;
	const [row] = await db
		.update(collection)
		.set(updates)
		.where(and(eq(collection.id, id), eq(collection.libraryId, libraryId)))
		.returning();
	if (!row) return null;
	await recordChange(db, {
		libraryId,
		entityType: 'collection',
		entityId: id,
		op: 'update',
		payload: row
	});
	return row;
}

export async function deleteCollection(libraryId: string, id: string) {
	const [row] = await db
		.delete(collection)
		.where(and(eq(collection.id, id), eq(collection.libraryId, libraryId)))
		.returning({ id: collection.id });
	if (!row) return false;
	await recordChange(db, {
		libraryId,
		entityType: 'collection',
		entityId: id,
		op: 'delete',
		payload: null
	});
	return true;
}

export async function addReferenceToCollection(
	libraryId: string,
	collectionId: string,
	referenceId: string
) {
	const [col] = await db
		.select({ id: collection.id })
		.from(collection)
		.where(and(eq(collection.id, collectionId), eq(collection.libraryId, libraryId)));
	if (!col) throw new CollectionNotFoundError();
	const [ref] = await db
		.select({ id: reference.id })
		.from(reference)
		.where(and(eq(reference.id, referenceId), eq(reference.libraryId, libraryId)));
	if (!ref) throw new Error('reference not found in library');
	const [row] = await db
		.insert(collectionReference)
		.values({ collectionId, referenceId })
		.onConflictDoNothing()
		.returning();
	if (!row) return false; // already a member
	await recordChange(db, {
		libraryId,
		entityType: 'collection_reference',
		entityId: `${collectionId}:${referenceId}`,
		op: 'create',
		payload: { collectionId, referenceId }
	});
	return true;
}

export async function removeReferenceFromCollection(
	libraryId: string,
	collectionId: string,
	referenceId: string
) {
	const [col] = await db
		.select({ id: collection.id })
		.from(collection)
		.where(and(eq(collection.id, collectionId), eq(collection.libraryId, libraryId)));
	if (!col) throw new CollectionNotFoundError();
	const [row] = await db
		.delete(collectionReference)
		.where(
			and(
				eq(collectionReference.collectionId, collectionId),
				eq(collectionReference.referenceId, referenceId)
			)
		)
		.returning({ collectionId: collectionReference.collectionId });
	if (!row) return false;
	await recordChange(db, {
		libraryId,
		entityType: 'collection_reference',
		entityId: `${collectionId}:${referenceId}`,
		op: 'delete',
		payload: null
	});
	return true;
}

export async function listCollectionReferences(libraryId: string, collectionId: string) {
	const [col] = await db
		.select({ id: collection.id })
		.from(collection)
		.where(and(eq(collection.id, collectionId), eq(collection.libraryId, libraryId)));
	if (!col) throw new CollectionNotFoundError();
	return db
		.select({ reference })
		.from(collectionReference)
		.innerJoin(reference, eq(collectionReference.referenceId, reference.id))
		.where(eq(collectionReference.collectionId, collectionId))
		.orderBy(asc(reference.citationKey));
}
