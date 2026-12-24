import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { badRequest, requireUser, unauthorized } from '#lib/server/api-guard.js';
import { renderCitations, EngineMissingError, type RenderFormat } from '#lib/server/csl/engine.js';
import { readStyle } from '#lib/server/csl/styles.js';
import { toCslItem, type CslItem } from '#lib/server/csl/to-csl-json.js';
import { resolveLibraryId } from '#lib/server/services/library.js';
import { listReferences } from '#lib/server/services/references.js';

const FORMATS: RenderFormat[] = ['html', 'text'];

export const POST: RequestHandler = async (event) => {
	if (!requireUser(event.locals.user)) return unauthorized();
	let parsed: unknown;
	try {
		parsed = await event.request.json();
	} catch {
		return badRequest('json body required');
	}
	const obj = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as {
		keys?: unknown;
		style?: unknown;
		format?: unknown;
	};
	const rawKeys = Array.isArray(obj.keys) ? obj.keys : [];
	if (rawKeys.length === 0 || rawKeys.length > 100) {
		return badRequest('keys: array of 1-100 citation keys required');
	}
	const keys = rawKeys.filter((key): key is string => typeof key === 'string' && key.trim() !== '');
	if (keys.length !== rawKeys.length) return badRequest('keys must be non-empty strings');
	const styleId = typeof obj.style === 'string' ? obj.style : 'apa';
	const styleXml = readStyle(styleId);
	if (styleXml === null) {
		return badRequest(`unknown style: ${styleId}`);
	}
	const format = FORMATS.includes(obj.format as RenderFormat)
		? (obj.format as RenderFormat)
		: 'text';

	const libraryId = await resolveLibraryId(event.locals.user, null);
	const { rows } = await listReferences(libraryId, { limit: 500 });
	const byKey = new Map(rows.map((reference) => [reference.citationKey, reference]));
	const items: CslItem[] = [];
	const clusters: string[][] = [];
	for (const key of keys) {
		const reference = byKey.get(key);
		if (!reference) return badRequest(`unknown citation key: ${key}`);
		items.push(toCslItem(reference));
		clusters.push([reference.id]);
	}

	try {
		const result = await renderCitations(items, styleXml, format, clusters);
		return json({ style: styleId, format, ...result });
	} catch (err) {
		if (err instanceof EngineMissingError) {
			return json(
				{
					error: err.message,
					hint: 'install the optional peer dependency: npm install citeproc'
				},
				{ status: 501 }
			);
		}
		throw err;
	}
};
