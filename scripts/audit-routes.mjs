#!/usr/bin/env node
/**
 * Phase 5 route audit (gate: `node scripts/audit-routes.mjs`).
 *
 * Walks src/routes/api for +server.ts files. Any file with a mutating
 * handler (export const POST|PATCH|PUT|DELETE) that references a library
 * (resolveLibraryId / resolveLibraryAccess / libraryId) must contain BOTH
 * 'resolveLibraryAccess' AND 'requireRole' — writes are editor/owner only.
 * Offending files are printed and the script exits 1; otherwise it exits 0
 * with a summary count.
 *
 * Exempt roots (reported, never checked):
 *   tokens/    user-scoped PAT routes (library pin validated on creation)
 *   libraries/ already owner-gated with requireRole('owner') (Phase 2)
 *   mcp/       PAT-authenticated; write tools gated by token maxRole
 *   csl/       POST /api/csl/render is a read-only render (contract: do not change)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const API_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'routes', 'api');

const MUTATING = /export\s+const\s+(POST|PATCH|PUT|DELETE)\b/;
const LIBRARY = /resolveLibraryId|resolveLibraryAccess|libraryId/;
// Gates must be invoked, not merely imported: a call site contains the
// bare identifier too, so this is a strict strengthening of the
// "file contains 'resolveLibraryAccess' AND 'requireRole'" rule.
const GATES = [
	{ name: 'resolveLibraryAccess', pattern: /resolveLibraryAccess\s*\(/ },
	{ name: 'requireRole', pattern: /requireRole\s*\(/ }
];
const EXEMPT_ROOTS = new Set(['tokens', 'libraries', 'mcp', 'csl']);

/**
 * Recursively collect every +server.ts under dir.
 *
 * @param {string} dir directory to walk
 * @param {string[]} [out] accumulator for discovered file paths
 * @returns {string[]} absolute paths of every +server.ts below dir
 */
function walk(dir, out = []) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) walk(full, out);
		else if (entry.name === '+server.ts') out.push(full);
	}
	return out;
}

const files = walk(API_ROOT).sort();
const exempt = [];
const offending = [];
let inScope = 0;
let checked = 0;

for (const file of files) {
	const rel = relative(API_ROOT, file).split(sep).join('/');
	const root = rel.split('/')[0];
	if (EXEMPT_ROOTS.has(root)) {
		exempt.push(rel);
		continue;
	}
	const src = readFileSync(file, 'utf8');
	if (!MUTATING.test(src)) continue;
	if (!LIBRARY.test(src)) continue;
	inScope += 1;
	const missing = GATES.filter((gate) => !gate.pattern.test(src)).map((gate) => gate.name);
	if (missing.length > 0) {
		offending.push(`${rel} (missing ${missing.join(' + ')})`);
	} else {
		checked += 1;
	}
}

console.log(`audit-routes: scanned ${files.length} +server.ts files under src/routes/api`);
console.log(`mutating handlers referencing a library: ${inScope}`);
console.log(`exempt from the requireRole check (${exempt.length}):`);
for (const rel of exempt) console.log(`  - ${rel}`);

if (offending.length > 0) {
	console.error(`OFFENDING (${offending.length}):`);
	for (const rel of offending) console.error(`  - ${rel}`);
	process.exit(1);
}

console.log(
	`OK: ${checked}/${inScope} library write routes gated with resolveLibraryAccess + requireRole, 0 offending`
);
