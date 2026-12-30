import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { LibraryNotFoundError, resolveLibraryAccess } from '#lib/server/services/library.js';
import { listMembers } from '#lib/server/services/members.js';
import { listInvites } from '#lib/server/services/invites.js';

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) redirect(302, '/login');
	const { libraryId, role } = await resolveLibraryAccess(event.locals.user, event.params.id).catch(
		(error: unknown): never => {
			if (error instanceof LibraryNotFoundError) redirect(302, '/library');
			throw error;
		}
	);
	const members = await listMembers(libraryId);
	// Invites are owner-only data: never load them for editor/viewer viewers.
	const invites = role === 'owner' ? await listInvites(libraryId) : [];
	return { libraryId, role, members, invites };
};
