/**
 * Library resolution (single-user Trilium-style, multi-tenancy headroom).
 *
 * The first library a user touches is auto-created ("My Library"); callers
 * may also pin an explicit libraryId (query param) for headroom.
 */
import { and, eq } from 'drizzle-orm';
import type { User } from 'better-auth';
import { db } from '../db.js';
import { library } from '../db/schema.js';
import { recordChange } from '../db/changelog.js';

export class LibraryNotFoundError extends Error {
	constructor() {
		super('library not found');
		this.name = 'LibraryNotFoundError';
	}
}

export async function getOrCreateDefaultLibrary(userId: string, name = 'My Library') {
	const [existing] = await db.select().from(library).where(eq(library.ownerId, userId)).limit(1);
	if (existing) return existing;
	const [created] = await db.insert(library).values({ name, ownerId: userId }).returning();
	if (!created) throw new Error('library insert returned no row');
	await recordChange(db, {
		libraryId: created.id,
		entityType: 'library',
		entityId: created.id,
		op: 'create',
		payload: created
	});
	return created;
}

/** Resolve the library for a request: explicit id (must be owned) or the default. */
export async function resolveLibraryId(
	user: Pick<User, 'id'>,
	requested?: string | null
): Promise<string> {
	if (requested) {
		const [lib] = await db
			.select({ id: library.id })
			.from(library)
			.where(and(eq(library.id, requested), eq(library.ownerId, user.id)));
		if (!lib) throw new LibraryNotFoundError();
		return lib.id;
	}
	const lib = await getOrCreateDefaultLibrary(user.id);
	return lib.id;
}
