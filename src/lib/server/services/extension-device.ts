/**
 * Device-style connect challenges for the browser extension popup.
 *
 * Flow: start (extension) → user approves in a signed-in web tab →
 * poll consumes the challenge exactly once and mints the PAT at that
 * moment, so no plaintext token is ever persisted. Conditional UPDATEs
 * make approve/consume race-safe: exactly one poller wins.
 */
import { and, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { db } from '../db.js';
import { extensionDevice } from '../db/schema.js';
import { createToken } from './tokens.js';

const CHALLENGE_TTL_MS = 10 * 60 * 1000;

export interface DeviceChallenge {
	code: string;
	verificationUrl: string;
}

export async function startDeviceChallenge(origin: string): Promise<DeviceChallenge> {
	const code = randomBytes(24).toString('hex');
	await db.delete(extensionDevice).where(lt(extensionDevice.expiresAt, new Date()));
	await db
		.insert(extensionDevice)
		.values({ code, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) });
	return { code, verificationUrl: `${origin}/extension/device?code=${code}` };
}

/** Returns true when this call performed the pending→approved transition. */
export async function approveDeviceChallenge(code: string, userId: string): Promise<boolean> {
	const [row] = await db
		.update(extensionDevice)
		.set({ userId, approvedAt: new Date() })
		.where(
			and(
				eq(extensionDevice.code, code),
				isNull(extensionDevice.approvedAt),
				eq(extensionDevice.consumed, false)
			)
		)
		.returning({ code: extensionDevice.code });
	return row != null;
}

export interface DevicePollResult {
	status: 'pending' | 'approved';
	pat?: string;
}

/**
 * Consume-once poll: the conditional update claims the challenge, then the
 * PAT is minted for the winner alone. Losers see 'approved' without a token
 * (they must not retry: the challenge is spent).
 */
export async function pollDeviceChallenge(code: string): Promise<DevicePollResult> {
	const [claimed] = await db
		.update(extensionDevice)
		.set({ consumed: true })
		.where(
			and(
				eq(extensionDevice.code, code),
				isNotNull(extensionDevice.approvedAt),
				eq(extensionDevice.consumed, false)
			)
		)
		.returning({ userId: extensionDevice.userId });
	if (!claimed) {
		const [existing] = await db
			.select({ consumed: extensionDevice.consumed, approvedAt: extensionDevice.approvedAt })
			.from(extensionDevice)
			.where(eq(extensionDevice.code, code));
		if (!existing) return { status: 'pending' };
		return existing.consumed ? { status: 'pending' } : { status: 'approved' };
	}
	if (!claimed.userId) throw new Error('challenge consumed without approval');
	const { plaintext } = await createToken(claimed.userId, 'Browser extension');
	return { status: 'approved', pat: plaintext };
}
