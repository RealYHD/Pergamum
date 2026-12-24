/**
 * Interchange integration tests: import BibTeX/RIS text through the real
 * services, export the library back, and re-import to prove collision
 * handling. Self-cleaning like services.test.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from './db.js';
import { user } from './db/schema.js';
import { getOrCreateDefaultLibrary } from './services/library.js';
import { deleteReference, listReferences } from './services/references.js';
import { exportText, importText } from './services/interchange.js';

const TEST_USER_ID = 'pergamum-interchange-test-user';
let libraryId: string;

const BIB_FIXTURE = `@article{interchange2026,
  title = {Interchange {Test}},
  author = {Deng, Harrison},
  year = {2026},
  journal = {Journal of Interchange}
}

@book{archive2025,
  title = {Archives of Pergamum},
  publisher = {Plenum Press},
  year = {2025}
}
`;

const RIS_FIXTURE = `TY  - JOUR
TI  - An RIS interchange test
AU  - Deng, Harrison
PY  - 2024
JO  - Journal of Interchange
KW  - ris
KW  - interchange
ER  -
`;

beforeAll(async () => {
	await db
		.insert(user)
		.values({
			id: TEST_USER_ID,
			name: 'Interchange Test',
			email: 'pergamum-interchange-test-user@example.invalid',
			emailVerified: true
		})
		.onConflictDoNothing();
	libraryId = (await getOrCreateDefaultLibrary(TEST_USER_ID, 'Interchange Library')).id;
});

afterAll(async () => {
	// Cascade: user -> library -> references/collections/tags/change_log.
	await db.delete(user).where(eq(user.id, TEST_USER_ID));
});

describe('interchange', () => {
	it('imports BibTeX text and exports it back', async () => {
		const report = await importText(libraryId, 'bibtex', BIB_FIXTURE);
		expect(report.imported).toBe(2);
		expect(report.skipped).toEqual([]);
		const { count } = await listReferences(libraryId);
		expect(count).toBeGreaterThanOrEqual(2);
		const out = await exportText(libraryId, 'bibtex');
		expect(out).toContain('@article{interchange2026,');
		expect(out).toContain('author = {Deng, Harrison},');
		expect(out).toContain('@book{archive2025,');
	});

	it('re-import collides on citation keys and reports skips', async () => {
		const report = await importText(libraryId, 'bibtex', BIB_FIXTURE);
		expect(report.imported).toBe(0);
		expect(report.skipped).toHaveLength(2);
	});

	it('imports RIS with a generated citation key and exports RIS', async () => {
		const report = await importText(libraryId, 'ris', RIS_FIXTURE);
		expect(report.imported).toBe(1);
		const { rows } = await listReferences(libraryId, { search: 'ris interchange' });
		const risRef = rows.find((row) => row.citationKey.startsWith('deng'));
		expect(risRef?.citationKey).toBe('deng2024');
		expect(risRef?.keywords).toBe('ris, interchange');
		const out = await exportText(libraryId, 'ris');
		expect(out).toContain('AU  - Deng, Harrison');
		expect(out).toContain('KW  - ris');
		for (const row of rows) await deleteReference(libraryId, row.id);
	});

	it('leaves the library empty after cleanup', async () => {
		const { rows } = await listReferences(libraryId);
		for (const row of rows) await deleteReference(libraryId, row.id);
		expect((await listReferences(libraryId)).count).toBe(0);
	});
});
