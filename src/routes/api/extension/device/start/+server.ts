import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { startDeviceChallenge } from '#lib/server/services/extension-device.js';

/** Extension popup: create a connect challenge for the given origin. */
export const POST: RequestHandler = async ({ request }) => {
	const origin = request.headers.get('origin') ?? new URL(request.url).origin;
	const challenge = await startDeviceChallenge(origin);
	return json(challenge);
};
