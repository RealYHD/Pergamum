/**
 * Library member management (multi-user Phase 3): list, change role, remove.
 *
 * Guards live here: roles can only be editor|viewer via setMemberRole (never
 * promoted to owner) and the last remaining owner can never be demoted or
 * removed (LastOwnerError -> routes answer 409).
 *
 * The last-owner check is a plain count-then-update/delete rather than a
 * transaction: acceptable for this single-replica app where owner changes are
 * rare and serialized by the owner-only route gate (no concurrent writers).
 */
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db.js';
import { libraryMember, user } from '../db/schema.js';
import type { LibraryRole } from './library.js';

/** Thrown when an operation would leave a library without any owner. */
export class LastOwnerError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'LastOwnerError';
	}
}

export interface MemberSummary {
	userId: string;
	name: string;
	email: string;
	role: LibraryRole;
	createdAt: Date;
}

/** Members of a library joined with their user rows, oldest membership first. */
export async function listMembers(libraryId: string): Promise<MemberSummary[]> {
	return db
		.select({
			userId: libraryMember.userId,
			name: user.name,
			email: user.email,
			role: libraryMember.role,
			createdAt: libraryMember.createdAt
		})
		.from(libraryMember)
		.innerJoin(user, eq(libraryMember.userId, user.id))
		.where(eq(libraryMember.libraryId, libraryId))
		.orderBy(libraryMember.createdAt);
}

/** Count owner memberships in a library (last-owner guard helper). */
async function countOwners(libraryId: string): Promise<number> {
	const [row] = await db
		.select({ count: sql<number>`count(*)` })
		.from(libraryMember)
		.where(and(eq(libraryMember.libraryId, libraryId), eq(libraryMember.role, 'owner')));
	return Number(row?.count ?? 0);
}

/**
 * Change a member's role to editor or viewer. 'owner' can never be granted
 * here (promotion to owner is out of scope for this API). Demoting the last
 * owner throws LastOwnerError; returns false when no membership matched.
 */
export async function setMemberRole(
	libraryId: string,
	targetUserId: string,
	role: 'editor' | 'viewer'
): Promise<boolean> {
	// Routes validate the body, but direct callers may not: refuse owner.
	if ((role as string) === 'owner') throw new Error('cannot promote via setMemberRole');

	const [target] = await db
		.select({ role: libraryMember.role })
		.from(libraryMember)
		.where(and(eq(libraryMember.libraryId, libraryId), eq(libraryMember.userId, targetUserId)));
	if (!target) return false;
	// Count-then-update (no transaction): fine single-replica, see file header.
	if (target.role === 'owner' && (await countOwners(libraryId)) <= 1) {
		throw new LastOwnerError('cannot demote the last owner');
	}

	const updated = await db
		.update(libraryMember)
		.set({ role })
		.where(and(eq(libraryMember.libraryId, libraryId), eq(libraryMember.userId, targetUserId)))
		.returning({ id: libraryMember.id });
	return updated.length > 0;
}

/**
 * Remove a member. Refuses to remove the last owner (LastOwnerError);
 * returns false when no membership matched.
 */
export async function removeMember(libraryId: string, targetUserId: string): Promise<boolean> {
	const [target] = await db
		.select({ role: libraryMember.role })
		.from(libraryMember)
		.where(and(eq(libraryMember.libraryId, libraryId), eq(libraryMember.userId, targetUserId)));
	if (!target) return false;
	// Count-then-delete (no transaction): fine single-replica, see file header.
	if (target.role === 'owner' && (await countOwners(libraryId)) <= 1) {
		throw new LastOwnerError('cannot remove the last owner');
	}

	const deleted = await db
		.delete(libraryMember)
		.where(and(eq(libraryMember.libraryId, libraryId), eq(libraryMember.userId, targetUserId)))
		.returning({ id: libraryMember.id });
	return deleted.length > 0;
}
