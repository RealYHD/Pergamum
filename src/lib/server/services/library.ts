/**
 * Library resolution (multi-user tenancy, Phase 1).
 *
 * Access is resolved through library_member rows: an explicit libraryId is
 * only accepted when the caller has a membership on it, otherwise the first
 * library a user touches is auto-created ("My Library") with the caller as
 * owner. Callers gate capabilities with requireRole (owner > editor > viewer).
 */
import { and, eq, sql } from 'drizzle-orm';
import type { User } from 'better-auth';
import { db } from '../db.js';
import { library, libraryMember } from '../db/schema.js';
import { recordChange } from '../db/changelog.js';

export type LibraryRole = 'owner' | 'editor' | 'viewer';

export class LibraryNotFoundError extends Error {
	constructor() {
		super('library not found');
		this.name = 'LibraryNotFoundError';
	}
}

export class ForbiddenError extends Error {
	constructor(message = 'forbidden') {
		super(message);
		this.name = 'ForbiddenError';
	}
}

/**
 * Get the user's default library, creating it (with an owner membership row)
 * on first touch. Race-safe: a per-user advisory lock serializes the
 * select-then-insert, so concurrent first-touch requests create exactly one
 * library and one owner membership.
 */
export async function getOrCreateDefaultLibrary(userId: string, name = 'My Library') {
	const { row, created } = await db.transaction(async (tx) => {
		await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
		const [existing] = await tx.select().from(library).where(eq(library.ownerId, userId)).limit(1);
		if (existing) {
			// Libraries created before memberships existed: ensure the owner row.
			await tx
				.insert(libraryMember)
				.values({ libraryId: existing.id, userId, role: 'owner' })
				.onConflictDoNothing();
			return { row: existing, created: false };
		}
		const [inserted] = await tx.insert(library).values({ name, ownerId: userId }).returning();
		if (!inserted) throw new Error('library insert returned no row');
		await tx
			.insert(libraryMember)
			.values({ libraryId: inserted.id, userId, role: 'owner' })
			.onConflictDoNothing();
		return { row: inserted, created: true };
	});
	if (created) {
		await recordChange(db, {
			libraryId: row.id,
			entityType: 'library',
			entityId: row.id,
			op: 'create',
			payload: row
		});
	}
	return row;
}

/**
 * Resolve the library (and the caller's role) for a request: explicit id
 * (must have a membership row) or the default library.
 * Throws LibraryNotFoundError when no membership exists.
 */
export async function resolveLibraryAccess(
	user: Pick<User, 'id'>,
	requested?: string | null
): Promise<{ libraryId: string; role: LibraryRole }> {
	const findRole = async (libraryId: string) => {
		const [membership] = await db
			.select({ role: libraryMember.role })
			.from(libraryMember)
			.where(and(eq(libraryMember.libraryId, libraryId), eq(libraryMember.userId, user.id)));
		return membership?.role ?? null;
	};

	const libraryId = requested || (await getOrCreateDefaultLibrary(user.id)).id;
	const role = await findRole(libraryId);
	if (!role) throw new LibraryNotFoundError();
	return { libraryId, role };
}

/**
 * Every library the user is a member of (library join library_member),
 * oldest first so switcher ordering is stable. Empty array when the user has
 * no memberships yet (before the default library is first touched).
 */
export async function listUserLibraries(
	userId: string
): Promise<Array<{ id: string; name: string; role: LibraryRole }>> {
	return db
		.select({ id: library.id, name: library.name, role: libraryMember.role })
		.from(libraryMember)
		.innerJoin(library, eq(libraryMember.libraryId, library.id))
		.where(eq(libraryMember.userId, userId))
		.orderBy(library.createdAt);
}

/** Resolve the library for a request: explicit id (must be a member) or the default. */
export async function resolveLibraryId(
	user: Pick<User, 'id'>,
	requested?: string | null
): Promise<string> {
	return (await resolveLibraryAccess(user, requested)).libraryId;
}

/** Throw ForbiddenError unless the access role is one of `roles`. */
export function requireRole(access: { role: LibraryRole }, ...roles: LibraryRole[]): void {
	if (!roles.includes(access.role)) throw new ForbiddenError();
}
