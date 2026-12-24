import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireUser, unauthorized } from '#lib/server/api-guard.js';
import { listStyles } from '#lib/server/csl/styles.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	return json({ styles: listStyles() });
};
