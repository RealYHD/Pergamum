import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from './db.js';
import { user } from './db/schema.js';
import { createToken, listTokens, revokeToken, verifyToken } from './services/tokens.js';

const TEST_USER_ID = 'pergamum-token-test-user';

beforeAll(async () => {
	await db
		.insert(user)
		.values({
			id: TEST_USER_ID,
			name: 'Token Test User',
			email: 'pergamum-token-test-user@example.invalid',
			emailVerified: true
		})
		.onConflictDoNothing();
});

afterAll(async () => {
	await db.delete(user).where(eq(user.id, TEST_USER_ID));
});

describe('personal access tokens', () => {
	it('creates a token whose plaintext verifies against the stored hash', async () => {
		const created = await createToken(TEST_USER_ID, 'verify-me');
		expect(created.plaintext.startsWith('pgt_')).toBe(true);
		const verified = await verifyToken(created.plaintext);
		expect(verified?.userId).toBe(TEST_USER_ID);
		await revokeToken(TEST_USER_ID, created.id);
	});

	it('rejects unknown and near-miss tokens', async () => {
		expect(await verifyToken('pgt_deadbeefdeadbeef')).toBeNull();
		const created = await createToken(TEST_USER_ID, 'near-miss');
		expect(await verifyToken(created.plaintext + 'x')).toBeNull();
		await revokeToken(TEST_USER_ID, created.id);
	});

	it('lists tokens without exposing hashes and revokes exactly once', async () => {
		const created = await createToken(TEST_USER_ID, 'revoke-me');
		const list = await listTokens(TEST_USER_ID);
		const row = list.find((t) => t.id === created.id);
		expect(row).toBeDefined();
		expect(row).not.toHaveProperty('tokenHash');
		expect(await revokeToken(TEST_USER_ID, created.id)).toBe(true);
		expect(await revokeToken(TEST_USER_ID, created.id)).toBe(false);
		expect(await verifyToken(created.plaintext)).toBeNull();
	});

	it('scopes revocation to the owning user', async () => {
		const created = await createToken(TEST_USER_ID, 'scope-check');
		expect(await revokeToken('some-other-user-id', created.id)).toBe(false);
		expect(await verifyToken(created.plaintext)).not.toBeNull();
		await revokeToken(TEST_USER_ID, created.id);
	});
});
