/**
 * Optional CSL rendering engine (citeproc-js).
 *
 * Pergamum is MIT; citeproc-js is copyleft (CPAL-1.0 OR AGPL-1.0), so it is
 * an OPTIONAL peer dependency: it is imported dynamically and its absence
 * degrades to EngineMissingError (routes answer 501 with an install hint)
 * instead of bundling copyleft code into an MIT distribution. Tests and CI
 * install it as a devDependency. See the plan log (Phase 5) for the decision.
 */
import { readFileSync } from 'node:fs';
import type { CslItem } from './to-csl-json.js';

export class EngineMissingError extends Error {
	constructor() {
		super('citation engine not installed');
		this.name = 'EngineMissingError';
	}
}

interface CiteprocEngine {
	updateItems(ids: string[]): void;
	setOutputFormat(format: string): void;
	appendCitationCluster(cluster: unknown): unknown;
	makeBibliography(): [unknown, string[]];
}

interface CiteprocModule {
	Engine: new (sys: unknown, styleXml: string, lang: string) => CiteprocEngine;
}

async function loadCiteproc(): Promise<CiteprocModule> {
	try {
		const mod = (await import('citeproc')) as unknown as { default?: CiteprocModule };
		const CSL = mod.default ?? (mod as unknown as CiteprocModule);
		if (typeof CSL.Engine !== 'function') throw new EngineMissingError();
		return CSL;
	} catch (err) {
		if (err instanceof EngineMissingError) throw err;
		throw new EngineMissingError();
	}
}

export type RenderFormat = 'html' | 'text';

function citationText(out: unknown): string {
	const first = Array.isArray(out) ? (out[0] as unknown) : undefined;
	const parts = Array.isArray(first) ? (first[1] as unknown) : undefined;
	return typeof parts === 'string' ? parts : '';
}

export interface RenderResult {
	citations: string[];
	bibliography: string[];
}

/**
 * Render in-text citation clusters and the bibliography for `items` under
 * `styleXml`. `clusters` is a list of item-id groups (one entry per
 * in-text citation to render).
 */
export async function renderCitations(
	items: CslItem[],
	styleXml: string,
	format: RenderFormat,
	clusters: string[][]
): Promise<RenderResult> {
	const CSL = await loadCiteproc();
	const byId = new Map(items.map((item) => [item.id, item]));
	const locale = readFileSync(new URL('./locales/en-US.xml', import.meta.url), 'utf8');
	const sys = {
		retrieveItem: (id: string) => byId.get(String(id)),
		retrieveLocale: () => locale,
		retrieveStyle: () => styleXml
	};
	const engine = new CSL.Engine(sys, styleXml, 'en-US');
	engine.setOutputFormat(format);
	engine.updateItems(items.map((item) => item.id));
	const citations = clusters.map((cluster) =>
		// appendCitationCluster (not preview*) so numeric styles number
		// clusters in document order against a shared registry. Return shape:
		// [[citationIndex, text, hash], ...].
		citationText(
			engine.appendCitationCluster({
				citationItems: cluster.map((id) => ({ id })),
				properties: {}
			})
		)
	);
	const [, entries] = engine.makeBibliography();
	const out = (value: string): string =>
		format === 'text'
			? value
					.replace(/<[^>]*>/g, '')
					.replace(/\s+/g, ' ')
					.trim()
			: value;
	return { citations: citations.map(out), bibliography: entries.map(out) };
}
