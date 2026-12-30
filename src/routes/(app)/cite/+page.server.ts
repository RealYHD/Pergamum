import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { listStyles } from '#lib/server/csl/styles.js';
import { LibraryNotFoundError, resolveLibraryAccess } from '#lib/server/services/library.js';
import { listReferences } from '#lib/server/services/references.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const { libraryId } = await resolveLibraryAccess(
		event.locals.user,
		event.url.searchParams.get('libraryId')
	).catch((error: unknown): never => {
		if (error instanceof LibraryNotFoundError) redirect(302, '/library');
		throw error;
	});
	const { rows } = await listReferences(libraryId, { limit: 200 });
	return {
		styles: listStyles(),
		references: rows.map((reference) => ({
			id: reference.id,
			citationKey: reference.citationKey,
			title: reference.title
		}))
	};
};
