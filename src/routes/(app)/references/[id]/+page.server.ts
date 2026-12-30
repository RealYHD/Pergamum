import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { LibraryNotFoundError, resolveLibraryAccess } from '#lib/server/services/library.js';
import { getReference } from '#lib/server/services/references.js';
import { listTags } from '#lib/server/services/tags.js';
import { listCollections } from '#lib/server/services/collections.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const { libraryId } = await resolveLibraryAccess(
		event.locals.user,
		event.url.searchParams.get('libraryId')
	).catch((error: unknown): never => {
		if (error instanceof LibraryNotFoundError) redirect(302, '/library');
		throw error;
	});
	const reference = await getReference(libraryId, event.params.id);
	if (!reference) redirect(302, '/library');
	const [tags, collections] = await Promise.all([listTags(libraryId), listCollections(libraryId)]);
	return { reference, tags, collections };
};
