import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, requireUser, unauthorized } from '#lib/server/api-guard.js';
import { lookupMetadata } from '#lib/server/lookup/index.js';

/**
 * POST /api/lookup {"identifier": "10.1038/..."} — returns { source, draft }
 * metadata for DOI / arXiv id / ISBN lookups. Draft is pre-fill material for
 * the capture flow; nothing is persisted here.
 */
export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		return badRequest('invalid JSON body');
	}
	const identifier =
		typeof body === 'object' && body !== null
			? (body as { identifier?: unknown }).identifier
			: undefined;
	if (typeof identifier !== 'string' || identifier.trim() === '') {
		return badRequest('identifier is required');
	}
	try {
		return json(await lookupMetadata(identifier.trim(), process.env.PERGAMUM_CONTACT_EMAIL));
	} catch (err) {
		const message = err instanceof Error ? err.message : '';
		if (message === 'unsupported identifier') return badRequest(message);
		if (message === 'not found') {
			return json({ error: 'no metadata found for identifier' }, { status: 404 });
		}
		throw err;
	}
};
