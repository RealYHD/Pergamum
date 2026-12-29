import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { RequestHandler } from './$types';

const DIST = join(process.cwd(), 'extension-dist');

/** Self-hosted extension zips for the library page's install card. */
export const GET: RequestHandler = ({ params }) => {
	const target = params.target === 'firefox' ? 'firefox-mv2' : 'chrome-mv3';
	const file = join(DIST, `${target}.zip`);
	if (!existsSync(file)) {
		return new Response('extension package not built in this image', { status: 404 });
	}
	const body = readFileSync(file);
	return new Response(body, {
		headers: {
			'Content-Type': 'application/zip',
			'Content-Disposition': `attachment; filename="pergamum-extension-${target}.zip"`,
			'Cache-Control': 'no-store'
		}
	});
};
