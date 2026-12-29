import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { startDeviceChallenge } from '#lib/server/services/extension-device.js';

/** Extension popup: create a connect challenge for the given origin. */
export const POST: RequestHandler = async ({ request }) => {
	const challenge = await startDeviceChallenge(new URL(request.url).origin);
	return json(challenge);
};
