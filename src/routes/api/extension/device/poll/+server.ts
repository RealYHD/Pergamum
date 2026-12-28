import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { pollDeviceChallenge } from '#lib/server/services/extension-device.js';

/** Extension popup polls here; the PAT is minted (and returned) exactly once. */
export const GET: RequestHandler = async ({ url }) => {
	const code = url.searchParams.get('code');
	if (!code) return json({ error: 'missing code' }, { status: 400 });
	const result = await pollDeviceChallenge(code);
	return json(result);
};
