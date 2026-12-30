/**
 * Personal access tokens (PATs) for non-browser clients: the browser
 * extension (Phase 4) and, later, the LibreOffice extension (Phase 6).
 *
 * Better Auth has no long-lived API-key plugin (its `access` plugin is
 * RBAC; `bearer` only converts ephemeral access tokens into sessions), so
 * tokens live in our own table: the plaintext (pgt_…) is shown once at
 * creation and only a sha256 hash is stored.
 *
 * Phase 4 scoping: a token may be pinned to one library (`libraryId`) and
 * capped at a `maxRole`. The legacy shape — `libraryId: null` +
 * `maxRole: 'full'` — stays unrestricted, so every token minted before
 * Phase 4 keeps behaving exactly as it did.
 */
import { and, eq } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { db } from '../db.js';
import { apiToken } from '../db/schema.js';

const TOKEN_PREFIX = 'pgt_';

/** 'full' = unrestricted (legacy default); owner > editor > viewer otherwise. */
export type TokenMaxRole = 'owner' | 'editor' | 'viewer' | 'full';

export interface CreateTokenOptions {
	/** Pin the token to one library; null/omitted = unrestricted. */
	libraryId?: string | null;
	/** Highest role the token may exercise; null library forces 'full'. */
	maxRole?: TokenMaxRole;
}

function hashToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

export async function createToken(
	userId: string,
	name: string,
	opts?: CreateTokenOptions
): Promise<{ id: string; plaintext: string }> {
	const plaintext = TOKEN_PREFIX + randomBytes(16).toString('hex');
	const [row] = await db
		.insert(apiToken)
		.values({
			userId,
			name,
			tokenHash: hashToken(plaintext),
			prefix: plaintext.slice(0, 8),
			libraryId: opts?.libraryId ?? null,
			maxRole: opts?.maxRole ?? 'full'
		})
		.returning({ id: apiToken.id });
	if (!row) throw new Error('token insert failed');
	return { id: row.id, plaintext };
}

export interface TokenSummary {
	id: string;
	name: string;
	prefix: string;
	libraryId: string | null;
	maxRole: TokenMaxRole;
	lastUsedAt: string | null;
	createdAt: string;
}

function toSummary(row: {
	id: string;
	name: string;
	prefix: string;
	libraryId: string | null;
	maxRole: TokenMaxRole;
	lastUsedAt: Date | null;
	createdAt: Date;
}): TokenSummary {
	return {
		id: row.id,
		name: row.name,
		prefix: row.prefix,
		libraryId: row.libraryId,
		maxRole: row.maxRole,
		lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
		createdAt: row.createdAt.toISOString()
	};
}

export async function listTokens(userId: string): Promise<TokenSummary[]> {
	const rows = await db
		.select({
			id: apiToken.id,
			name: apiToken.name,
			prefix: apiToken.prefix,
			libraryId: apiToken.libraryId,
			maxRole: apiToken.maxRole,
			lastUsedAt: apiToken.lastUsedAt,
			createdAt: apiToken.createdAt
		})
		.from(apiToken)
		.where(eq(apiToken.userId, userId));
	return rows.map(toSummary);
}

export async function revokeToken(userId: string, id: string): Promise<boolean> {
	const deleted = await db
		.delete(apiToken)
		.where(and(eq(apiToken.id, id), eq(apiToken.userId, userId)))
		.returning({ id: apiToken.id });
	return deleted.length > 0;
}

export interface VerifiedToken {
	id: string;
	userId: string;
	libraryId: string | null;
	maxRole: TokenMaxRole;
	scope: string;
}

/** Resolve a plaintext token to its owner + scope; null when unknown/revoked. */
export async function verifyToken(plaintext: string): Promise<VerifiedToken | null> {
	const [row] = await db
		.select({
			id: apiToken.id,
			userId: apiToken.userId,
			libraryId: apiToken.libraryId,
			maxRole: apiToken.maxRole,
			scope: apiToken.scope
		})
		.from(apiToken)
		.where(eq(apiToken.tokenHash, hashToken(plaintext)));
	if (!row) return null;
	await db.update(apiToken).set({ lastUsedAt: new Date() }).where(eq(apiToken.id, row.id));
	return {
		id: row.id,
		userId: row.userId,
		libraryId: row.libraryId,
		maxRole: row.maxRole,
		scope: row.scope
	};
}
