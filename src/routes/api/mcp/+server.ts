/**
 * Streamable-HTTP MCP endpoint (Trilium-style: plain HTTP, PAT auth).
 *
 * Stateless: every POST gets a fresh McpServer + transport pair, so the
 * endpoint scales horizontally and needs no session store. Auth is a
 * Pergamum PAT in the Authorization header — accepted raw (Trilium/ETAPI
 * convention) or with a `Bearer ` prefix.
 *
 * Tools wrap the existing services (references, collections, CSL render)
 * so MCP clients get the same library surface as the REST API.
 */
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { verifyToken } from '#lib/server/services/tokens.js';
import { getOrCreateDefaultLibrary } from '#lib/server/services/library.js';
import { createReference, listReferences } from '#lib/server/services/references.js';
import { listCollections } from '#lib/server/services/collections.js';
import { listStyles, readStyle, styleUsesSuperscript } from '#lib/server/csl/styles.js';
import { renderCitations, EngineMissingError } from '#lib/server/csl/engine.js';
import { toCslItem } from '#lib/server/csl/to-csl-json.js';

const SERVER_INFO = { name: 'pergamum', version: '1.0.0' } as const;

function patFromRequest(request: Request): string | null {
	const header = request.headers.get('authorization');
	if (!header) return null;
	const trimmed = header.trim();
	const prefix = trimmed.slice(0, 7).toLowerCase();
	return prefix === 'bearer ' ? trimmed.slice(7).trim() : trimmed;
}

function text(value: unknown) {
	return { content: [{ type: 'text' as const, text: JSON.stringify(value) }] };
}

function fail(message: string) {
	return { content: [{ type: 'text' as const, text: message }], isError: true };
}

/** Roles that may run write tools; 'viewer' is read-only, 'full' is legacy/unrestricted. */
const WRITE_ROLES = new Set(['full', 'owner', 'editor']);

interface TokenContext {
	userId: string;
	/** Library the PAT is pinned to; null = resolve the user's default library. */
	libraryId: string | null;
	maxRole: string;
}

function buildServer(ctx: TokenContext): McpServer {
	const { userId, maxRole } = ctx;
	const server = new McpServer(SERVER_INFO);

	// Working library: token.libraryId ?? the user's default library,
	// resolved once per server instance (each POST builds a fresh one).
	let workingLibraryId: string | null = null;
	const workingLibrary = async (): Promise<string> => {
		workingLibraryId ??= ctx.libraryId ?? (await getOrCreateDefaultLibrary(userId)).id;
		return workingLibraryId;
	};
	/** Write gate: every mutating tool calls this first; reads are always allowed. */
	const canWrite = (): boolean => WRITE_ROLES.has(maxRole);

	server.tool(
		'search_references',
		'Search the Pergamum library by title/key/author text.',
		{ query: z.string().min(1), limit: z.number().int().positive().max(100).optional() },
		async ({ query, limit }) => {
			const libraryId = await workingLibrary();
			const { rows } = await listReferences(libraryId, {
				search: query,
				limit: limit ?? 20
			});
			return text(
				rows.map((r) => ({
					citationKey: r.citationKey,
					entryType: r.entryType,
					title: r.title,
					authors: r.authors,
					year: r.year,
					doi: r.doi
				}))
			);
		}
	);

	server.tool(
		'get_reference',
		'Fetch one reference by its citation key (full field set).',
		{ citationKey: z.string().min(1) },
		async ({ citationKey }) => {
			const libraryId = await workingLibrary();
			const { rows } = await listReferences(libraryId, {
				search: citationKey,
				limit: 50
			});
			const row = rows.find((r) => r.citationKey === citationKey);
			if (!row) return fail(`unknown citation key: ${citationKey}`);
			return text(row);
		}
	);

	server.tool(
		'add_reference',
		'Add a reference to the library (citationKey required).',
		{
			citationKey: z.string().min(1),
			title: z.string().optional(),
			authors: z.array(z.string()).optional(),
			year: z.number().int().optional(),
			entryType: z.string().optional(),
			journal: z.string().optional(),
			doi: z.string().optional(),
			url: z.string().optional()
		},
		async (input) => {
			if (!canWrite()) return fail(`token maxRole "${maxRole}" does not allow writes`);
			const libraryId = await workingLibrary();
			try {
				const row = await createReference(libraryId, input);
				return text({ id: row.id, citationKey: row.citationKey });
			} catch {
				return fail(`could not create reference: ${input.citationKey}`);
			}
		}
	);

	server.tool('list_styles', 'List the bundled CSL citation styles.', {}, () => text(listStyles()));

	server.tool('list_collections', 'List the library collections.', {}, async () => {
		const libraryId = await workingLibrary();
		const rows = await listCollections(libraryId);
		return text(rows.map((c) => ({ id: c.id, name: c.name })));
	});

	server.tool(
		'render_citations',
		'Render citation keys (and bibliography) in a CSL style.',
		{
			keys: z.array(z.string().min(1)).min(1).max(100),
			style: z.string().optional(),
			format: z.enum(['html', 'text']).optional()
		},
		async ({ keys, style, format }) => {
			const styleId = style ?? 'apa';
			const styleXml = readStyle(styleId);
			if (styleXml === null) return fail(`unknown style: ${styleId}`);
			const libraryId = await workingLibrary();
			const { rows } = await listReferences(libraryId, { limit: 500 });
			const byKey = new Map(rows.map((r) => [r.citationKey, r]));
			const items = [];
			const clusters: string[][] = [];
			for (const key of keys) {
				const reference = byKey.get(key);
				if (!reference) return fail(`unknown citation key: ${key}`);
				items.push(toCslItem(reference));
				clusters.push([reference.id]);
			}
			try {
				const result = await renderCitations(items, styleXml, format ?? 'text', clusters);
				return text({
					style: styleId,
					superscript: styleUsesSuperscript(styleId),
					...result
				});
			} catch (err) {
				if (err instanceof EngineMissingError) {
					return fail(err.message);
				}
				throw err;
			}
		}
	);

	return server;
}

async function handle(request: Request): Promise<Response> {
	const token = patFromRequest(request);
	if (!token) {
		return json({ error: 'missing PAT: send it in the Authorization header' }, { status: 401 });
	}
	const verified = await verifyToken(token);
	if (!verified) {
		return json({ error: 'unknown or revoked token' }, { status: 401 });
	}

	let body: unknown;
	const raw = await request.text();
	if (raw.trim() !== '') {
		try {
			body = JSON.parse(raw);
		} catch {
			return json({ error: 'invalid JSON body' }, { status: 400 });
		}
	}

	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true
	});
	const server = buildServer({
		userId: verified.userId,
		libraryId: verified.libraryId,
		maxRole: verified.maxRole
	});
	await server.connect(transport);
	try {
		return await transport.handleRequest(request, { parsedBody: body });
	} finally {
		await transport.close();
		await server.close();
	}
}

export const POST: RequestHandler = ({ request }) => handle(request);

export const GET: RequestHandler = () =>
	json({ error: 'stateless MCP endpoint: POST only' }, { status: 405, headers: { allow: 'POST' } });

export const DELETE: RequestHandler = () =>
	json({ error: 'stateless MCP endpoint: POST only' }, { status: 405, headers: { allow: 'POST' } });
