import type { PageServerLoad } from './$types';
import { resolveLibraryId } from '#lib/server/services/library.js';
import { listReferences } from '#lib/server/services/references.js';
import { listTags } from '#lib/server/services/tags.js';
import { listCollections } from '#lib/server/services/collections.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) throw new Error('unauthorized');
	const libraryId = await resolveLibraryId(event.locals.user, null);
	const [refs, tags, collections] = await Promise.all([
		listReferences(libraryId, {}),
		listTags(libraryId),
		listCollections(libraryId)
	]);
	const { rows, count } = refs;
	return { references: rows, count, tags, collections };
};
