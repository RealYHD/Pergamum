import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => ({
	code: url.searchParams.get('code') ?? ''
});
