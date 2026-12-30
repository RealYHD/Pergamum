import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { listTokens } from '#lib/server/services/tokens.js';
import { listUserLibraries } from '#lib/server/services/library.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const [tokens, libraries] = await Promise.all([
		listTokens(event.locals.user.id),
		listUserLibraries(event.locals.user.id)
	]);
	return { tokens, libraries };
};
