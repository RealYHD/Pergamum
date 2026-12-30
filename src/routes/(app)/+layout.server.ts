import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { listUserLibraries } from '#lib/server/services/library.js';

/** App shell guard: everything under (app) requires a session. */
export const load: LayoutServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const user = event.locals.user;
	const libraries = await listUserLibraries(user.id);
	// Active library = valid ?libraryId, else the oldest membership (or null).
	const requested = event.url.searchParams.get('libraryId');
	const activeLibraryId =
		requested && libraries.some((entry) => entry.id === requested)
			? requested
			: (libraries[0]?.id ?? null);
	return { user, libraries, activeLibraryId };
};
