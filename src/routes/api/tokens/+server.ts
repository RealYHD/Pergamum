import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, requireUser, unauthorized } from '#lib/server/api-guard.js';
import { createToken, listTokens } from '#lib/server/services/tokens.js';

export const GET: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	const tokens = await listTokens(event.locals.user.id);
	return json({ tokens });
};

export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let parsed: unknown;
	try {
		parsed = await event.request.json();
	} catch {
		return badRequest('json body required');
	}
	const name =
		typeof parsed === 'object' && parsed !== null && 'name' in parsed
			? typeof parsed.name === 'string'
				? parsed.name.trim()
				: ''
			: '';
	if (!name || name.length > 100) return badRequest('name required (max 100 chars)');
	const token = await createToken(event.locals.user.id, name);
	return json({ ...token, name }, { status: 201 });
};
