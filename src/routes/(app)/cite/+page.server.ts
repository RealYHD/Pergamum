import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { listStyles } from '#lib/server/csl/styles.js';
import { resolveLibraryId } from '#lib/server/services/library.js';
import { listReferences } from '#lib/server/services/references.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const libraryId = await resolveLibraryId(event.locals.user, null);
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
