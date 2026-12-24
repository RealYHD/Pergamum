import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { listTokens } from '#lib/server/services/tokens.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const tokens = await listTokens(event.locals.user.id);
	return { tokens };
};
