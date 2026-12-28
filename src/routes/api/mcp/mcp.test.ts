import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db.js';
import { user } from '#lib/server/db/schema.js';
import { createToken } from '#lib/server/services/tokens.js';
import { POST } from './+server.js';

const TEST_USER_ID = 'pergamum-mcp-test-user';
let pat = '';

async function rpc(method: string, params?: unknown, token = pat) {
	const res = await POST({
		request: new Request('http://localhost/api/mcp', {
			method: 'POST',
			headers: {
				accept: 'application/json, text/event-stream',
				'content-type': 'application/json',
				...(token ? { authorization: token } : {})
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
		})
	} as never);
	return res.json();
}

beforeAll(async () => {
	await db
		.insert(user)
		.values({
			id: TEST_USER_ID,
			name: 'MCP Test User',
			email: 'pergamum-mcp-test-user@example.invalid',
			emailVerified: true
		})
		.onConflictDoNothing();
	pat = (await createToken(TEST_USER_ID, 'mcp-test')).plaintext;
});

afterAll(async () => {
	await db.delete(user).where(eq(user.id, TEST_USER_ID));
});

describe('MCP endpoint', () => {
	it('rejects missing and unknown tokens', async () => {
		const noToken = await POST({
			request: new Request('http://localhost/api/mcp', {
				method: 'POST',
				headers: {
					accept: 'application/json, text/event-stream',
					'content-type': 'application/json'
				},
				body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })
			})
		} as never);
		expect(noToken.status).toBe(401);
		const bad = await POST({
			request: new Request('http://localhost/api/mcp', {
				method: 'POST',
				headers: {
					accept: 'application/json, text/event-stream',
					'content-type': 'application/json',
					authorization: 'pgt_nope'
				},
				body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })
			})
		} as never);
		expect(bad.status).toBe(401);
	});

	it('answers initialize and lists the tools', async () => {
		const init = (await rpc('initialize', {
			protocolVersion: '2025-06-18',
			capabilities: {},
			clientInfo: { name: 'test', version: '0' }
		})) as { jsonrpc: string; result: { serverInfo: { name: string } } };
		expect(init.result.serverInfo.name).toBe('pergamum');
		const list = (await rpc('tools/list')) as {
			result: { tools: { name: string }[] };
		};
		const names = list.result.tools.map((t) => t.name);
		for (const expected of [
			'search_references',
			'get_reference',
			'add_reference',
			'list_styles',
			'list_collections',
			'render_citations'
		]) {
			expect(names).toContain(expected);
		}
	});

	it('round-trips a reference through add, search and render', async () => {
		const add = (await rpc('tools/call', {
			name: 'add_reference',
			arguments: { citationKey: 'mcp-test-1', title: 'MCP Round Trip', year: 2024 }
		})) as { result: { content: { text: string }[] } };
		const created = JSON.parse(add.result.content[0].text);
		expect(created.citationKey).toBe('mcp-test-1');

		const search = (await rpc('tools/call', {
			name: 'search_references',
			arguments: { query: 'MCP Round Trip' }
		})) as { result: { content: { text: string }[] } };
		const rows = JSON.parse(search.result.content[0].text);
		expect(rows.some((r: { citationKey: string }) => r.citationKey === 'mcp-test-1')).toBe(true);

		const render = (await rpc('tools/call', {
			name: 'render_citations',
			arguments: { keys: ['mcp-test-1'], style: 'apa' }
		})) as { result: { content: { text: string }[] } };
		const rendered = JSON.parse(render.result.content[0].text);
		expect(rendered.citations.length).toBe(1);
	});

	it('refuses GET with 405', async () => {
		const { GET } = await import('./+server.js');
		const res = await GET({} as never);
		expect(res.status).toBe(405);
	});
});
