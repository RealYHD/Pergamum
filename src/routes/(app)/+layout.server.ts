import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

/** App shell guard: everything under (app) requires a session. */
export const load: LayoutServerLoad = (event) => {
	if (!event.locals.user) redirect(302, '/login');
	return { user: event.locals.user };
};
