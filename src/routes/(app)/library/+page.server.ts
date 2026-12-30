import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { LibraryNotFoundError, resolveLibraryAccess } from '#lib/server/services/library.js';
import { listReferences } from '#lib/server/services/references.js';
import { listTags } from '#lib/server/services/tags.js';
import { listCollections } from '#lib/server/services/collections.js';

// Must match the default pageSize in +page.svelte so the first render and
// the first client refresh fetch the same window.
const _PAGE_SIZE = 50;

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) throw new Error('unauthorized');
	const { libraryId, role } = await resolveLibraryAccess(
		event.locals.user,
		event.url.searchParams.get('libraryId')
	).catch((error: unknown): never => {
		if (error instanceof LibraryNotFoundError) redirect(302, '/library');
		throw error;
	});
	const [refs, tags, collections] = await Promise.all([
		listReferences(libraryId, { limit: _PAGE_SIZE, offset: 0 }),
		listTags(libraryId),
		listCollections(libraryId)
	]);
	const { rows, count } = refs;
	return { libraryId, references: rows, count, pageSize: _PAGE_SIZE, tags, collections, role };
};
