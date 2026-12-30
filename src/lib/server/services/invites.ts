/**
 * Library invites (multi-user Phase 2): an owner invites by email, the
 * invitee's next authenticated request claims membership automatically
 * (hooks.server.ts calls claimInvitesForUser on every request).
 *
 * Tokens: 32 random bytes shown once as plaintext; only the sha256 hash is
 * persisted (same pattern as PATs in tokens.ts). Invites expire after 7
 * days and can never carry the 'owner' role.
 */
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { db } from '../db.js';
import { libraryInvite, libraryMember } from '../db/schema.js';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type InviteRole = 'editor' | 'viewer';

export type InviteRow = typeof libraryInvite.$inferSelect;

/** Every column except tokenHash — invite rows never leave the server with it. */
const inviteColumns = {
	id: libraryInvite.id,
	libraryId: libraryInvite.libraryId,
	email: libraryInvite.email,
	role: libraryInvite.role,
	createdBy: libraryInvite.createdBy,
	expiresAt: libraryInvite.expiresAt,
	acceptedAt: libraryInvite.acceptedAt,
	createdAt: libraryInvite.createdAt
};

export interface CreateInviteInput {
	email: string;
	role?: InviteRole;
}

/** sha256 hex digest of an invite token — the only form ever stored. */
export function hashInviteToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

/**
 * Create an invite for `libraryId`. Returns the row (minus tokenHash) and
 * the plaintext token — show it once, it cannot be recovered afterwards.
 * Email is stored lowercased so claim matching is case-insensitive.
 */
export async function createInvite(
	libraryId: string,
	createdByUserId: string,
	input: CreateInviteInput
): Promise<{ invite: Omit<InviteRow, 'tokenHash'>; token: string }> {
	const token = randomBytes(32).toString('hex');
	const [invite] = await db
		.insert(libraryInvite)
		.values({
			libraryId,
			createdBy: createdByUserId,
			email: input.email.trim().toLowerCase(),
			role: input.role ?? 'viewer',
			tokenHash: hashInviteToken(token),
			expiresAt: new Date(Date.now() + INVITE_TTL_MS)
		})
		.returning(inviteColumns);
	if (!invite) throw new Error('invite insert returned no row');
	return { invite, token };
}

/** Pending (unaccepted) invites for a library, newest first, no tokenHash. */
export async function listInvites(libraryId: string): Promise<Omit<InviteRow, 'tokenHash'>[]> {
	return db
		.select(inviteColumns)
		.from(libraryInvite)
		.where(and(eq(libraryInvite.libraryId, libraryId), isNull(libraryInvite.acceptedAt)))
		.orderBy(desc(libraryInvite.createdAt));
}

/** Revoke one invite, scoped to its library. Returns false when nothing matched. */
export async function revokeInvite(libraryId: string, inviteId: string): Promise<boolean> {
	const deleted = await db
		.delete(libraryInvite)
		.where(and(eq(libraryInvite.id, inviteId), eq(libraryInvite.libraryId, libraryId)))
		.returning({ id: libraryInvite.id });
	return deleted.length > 0;
}

/**
 * Claim every pending, unexpired invite addressed to `email` (case-insensitive)
 * for `userId`: insert the membership (idempotent — never duplicates an
 * existing one) and mark the invite accepted, atomically per invite.
 * Returns the number of invites claimed.
 */
export async function claimInvitesForUser(userId: string, email: string): Promise<number> {
	const now = new Date();
	const candidates = await db
		.select({ id: libraryInvite.id, libraryId: libraryInvite.libraryId, role: libraryInvite.role })
		.from(libraryInvite)
		.where(
			and(
				isNull(libraryInvite.acceptedAt),
				gt(libraryInvite.expiresAt, now),
				sql`lower(${libraryInvite.email}) = lower(${email})`
			)
		);

	let claimed = 0;
	for (const candidate of candidates) {
		await db.transaction(async (tx) => {
			await tx
				.insert(libraryMember)
				.values({ libraryId: candidate.libraryId, userId, role: candidate.role })
				.onConflictDoNothing();
			await tx
				.update(libraryInvite)
				.set({ acceptedAt: now })
				.where(eq(libraryInvite.id, candidate.id));
		});
		claimed += 1;
	}
	return claimed;
}
