/**
 * Service-level integration tests (Phase 2 gates).
 *
 * These hit the dev Postgres (host port 5433) through the real services and
 * clean up after themselves: a synthetic user is inserted, its library
 * (and everything cascading from it) is deleted afterwards.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { db } from './db.js';
import { library, libraryInvite, libraryMember, user, apiToken } from './db/schema.js';
import {
	ForbiddenError,
	LibraryNotFoundError,
	getOrCreateDefaultLibrary,
	requireRole,
	resolveLibraryAccess,
	resolveLibraryId
} from './services/library.js';
import {
	createReference,
	deleteReference,
	getReference,
	listReferences,
	updateReference
} from './services/references.js';
import { createTag, deleteTag, listTags } from './services/tags.js';
import {
	addReferenceToCollection,
	createCollection,
	deleteCollection,
	listCollectionReferences,
	listCollections,
	removeReferenceFromCollection
} from './services/collections.js';
import {
	AttachmentTooLargeError,
	AttachmentTypeNotAllowedError,
	attachmentLimits,
	deleteAttachment,
	getAttachmentForDownload,
	listAttachments,
	uploadAttachment
} from './services/attachments.js';
import {
	AnnotationNotFoundError,
	createAnnotation,
	deleteAnnotation,
	listAnnotations,
	updateAnnotation
} from './services/annotations.js';
import { currentVersion, getChanges } from './services/delta.js';
import { isUniqueViolation } from './api-guard.js';
import { isAdmin } from './services/admin.js';
import {
	claimInvitesForUser,
	createInvite,
	hashInviteToken,
	listInvites,
	revokeInvite
} from './services/invites.js';
import {
	approveDeviceChallenge,
	pollDeviceChallenge,
	startDeviceChallenge
} from './services/extension-device.js';
import { LastOwnerError, listMembers, removeMember, setMemberRole } from './services/members.js';
import { createToken, listTokens, verifyToken } from './services/tokens.js';

const TEST_USER_ID = 'pergamum-test-user';
let libraryId: string;

beforeAll(async () => {
	await db
		.insert(user)
		.values({
			id: TEST_USER_ID,
			name: 'Pergamum Test User',
			email: 'pergamum-test-user@example.invalid',
			emailVerified: true
		})
		.onConflictDoNothing();
	const lib = await getOrCreateDefaultLibrary(TEST_USER_ID, 'Test Library');
	libraryId = lib.id;
});

afterAll(async () => {
	// Cascade: user -> library -> references/collections/tags/change_log.
	await db.delete(user).where(eq(user.id, TEST_USER_ID));
});

describe('library', () => {
	it('getOrCreateDefaultLibrary is idempotent', async () => {
		const a = await getOrCreateDefaultLibrary(TEST_USER_ID);
		const b = await getOrCreateDefaultLibrary(TEST_USER_ID);
		expect(a.id).toBe(b.id);
	});

	it('resolveLibraryId pins owned libraries and rejects others', async () => {
		expect(await resolveLibraryId({ id: TEST_USER_ID }, libraryId)).toBe(libraryId);
		await expect(
			resolveLibraryId({ id: TEST_USER_ID }, '00000000-0000-0000-0000-000000000000')
		).rejects.toThrow(LibraryNotFoundError);
	});
});

describe('library membership', () => {
	const MEMBER_OWNER = 'pergamum-test-member-owner';
	const MEMBER_VIEWER = 'pergamum-test-member-viewer';
	const MEMBER_RACER = 'pergamum-test-member-racer';
	let memberLibraryId: string;

	beforeAll(async () => {
		for (const [id, name] of [
			[MEMBER_OWNER, 'Membership Owner'],
			[MEMBER_VIEWER, 'Membership Viewer'],
			[MEMBER_RACER, 'Membership Racer']
		]) {
			await db
				.insert(user)
				.values({ id, name, email: `${id}@example.invalid`, emailVerified: true })
				.onConflictDoNothing();
		}
		const lib = await getOrCreateDefaultLibrary(MEMBER_OWNER, 'Membership Library');
		memberLibraryId = lib.id;
	});

	afterAll(async () => {
		// Cascade: user -> library + library_member rows.
		for (const id of [MEMBER_OWNER, MEMBER_VIEWER, MEMBER_RACER]) {
			await db.delete(user).where(eq(user.id, id));
		}
	});

	it("rejects a second user resolving the first user's library", async () => {
		await expect(resolveLibraryAccess({ id: MEMBER_VIEWER }, memberLibraryId)).rejects.toThrow(
			LibraryNotFoundError
		);
		await expect(resolveLibraryId({ id: MEMBER_VIEWER }, memberLibraryId)).rejects.toThrow(
			LibraryNotFoundError
		);
	});

	it('resolves a directly-inserted viewer membership and gates it with requireRole', async () => {
		await db
			.insert(libraryMember)
			.values({ libraryId: memberLibraryId, userId: MEMBER_VIEWER, role: 'viewer' });
		const access = await resolveLibraryAccess({ id: MEMBER_VIEWER }, memberLibraryId);
		expect(access).toEqual({ libraryId: memberLibraryId, role: 'viewer' });
		expect(() => requireRole(access, 'editor', 'owner')).toThrow(ForbiddenError);
		expect(() => requireRole(access, 'viewer')).not.toThrow();
	});

	it('resolves an owner membership as owner', async () => {
		const access = await resolveLibraryAccess({ id: MEMBER_OWNER }, memberLibraryId);
		expect(access.role).toBe('owner');
		expect(() => requireRole(access, 'owner')).not.toThrow();
	});

	it('creates exactly one library and one owner membership under concurrency', async () => {
		const [a, b] = await Promise.all([
			getOrCreateDefaultLibrary(MEMBER_RACER, 'Race Library'),
			getOrCreateDefaultLibrary(MEMBER_RACER, 'Race Library')
		]);
		expect(a.id).toBe(b.id);

		const libs = await db
			.select({ id: library.id })
			.from(library)
			.where(eq(library.ownerId, MEMBER_RACER));
		expect(libs).toHaveLength(1);

		const members = await db
			.select()
			.from(libraryMember)
			.where(and(eq(libraryMember.libraryId, a.id), eq(libraryMember.userId, MEMBER_RACER)));
		expect(members).toHaveLength(1);
		expect(members[0]?.role).toBe('owner');
	});
});

describe('reference CRUD', () => {
	it('creates, fetches, updates and deletes a reference', async () => {
		const created = await createReference(libraryId, {
			citationKey: 'test:pergamum2026',
			entryType: 'article',
			title: 'A study of Pergamum altars',
			authors: ['Harrison Deng'],
			year: 2026,
			doi: '10.9999/test.1',
			extra: { customField: 'value' }
		});
		expect(created.citationKey).toBe('test:pergamum2026');

		const fetched = await getReference(libraryId, created.id);
		expect(fetched?.title).toBe('A study of Pergamum altars');
		expect(fetched?.authors).toEqual(['Harrison Deng']);
		expect(fetched?.tags).toEqual([]);

		const updated = await updateReference(libraryId, created.id, { year: 2027 });
		expect(updated?.year).toBe(2027);
		expect(updated?.title).toBe('A study of Pergamum altars');

		expect(await deleteReference(libraryId, created.id)).toBe(true);
		expect(await getReference(libraryId, created.id)).toBeNull();
	});

	it('finds references via Postgres FTS', async () => {
		const created = await createReference(libraryId, {
			citationKey: 'test:fts1',
			title: 'Ziggurats and archives of ancient Pergamum',
			abstract: 'Full-text search over reference fields.'
		});
		const { rows, count } = await listReferences(libraryId, { search: 'pergamum' });
		expect(count).toBeGreaterThanOrEqual(1);
		expect(rows.some((row) => row.id === created.id)).toBe(true);
		await deleteReference(libraryId, created.id);
	});

	it('paginates with limit/offset and reports the unpaged count', async () => {
		const created: string[] = [];
		for (const suffix of ['a', 'b', 'c']) {
			const row = await createReference(libraryId, {
				citationKey: `test:page-${suffix}`,
				title: `Pagingprobe ${suffix}`
			});
			created.push(row.id);
		}

		const first = await listReferences(libraryId, { search: 'pagingprobe', limit: 2, offset: 0 });
		expect(first.count).toBe(3);
		expect(first.rows).toHaveLength(2);
		const second = await listReferences(libraryId, {
			search: 'pagingprobe',
			limit: 2,
			offset: 2
		});
		expect(second.rows).toHaveLength(1);
		const ids = [...first.rows, ...second.rows].map((r) => r.id);
		expect(new Set(ids).size).toBe(ids.length); // no overlap between pages
		expect(new Set(ids)).toEqual(new Set(created));

		// Out-of-range offset yields an empty page, not an error.
		const pastEnd = await listReferences(libraryId, {
			search: 'pagingprobe',
			limit: 2,
			offset: 999
		});
		expect(pastEnd.rows).toEqual([]);
		expect(pastEnd.count).toBe(3);

		for (const id of created) await deleteReference(libraryId, id);
	});

	it('searches across fields, tags, collections, extra, and annotations', async () => {
		const tag = await createTag(libraryId, { name: 'searchprobe-tag' });
		const col = await createCollection(libraryId, { name: 'Searchprobe Shelf' });
		const ref = await createReference(libraryId, {
			citationKey: 'search:probe',
			entryType: 'inproceedings',
			title: 'Unremarkable title',
			authors: ['Zebra Quasar'],
			journal: 'Journal of Rare Things',
			doi: '10.4242/unique-doi-xyz',
			year: 1999,
			extra: { customField: 'quuxmark' },
			tagIds: [tag.id]
		});
		await addReferenceToCollection(libraryId, col.id, ref.id);
		const att = await uploadAttachment(libraryId, ref.id, {
			filename: 'quux-figure.pdf',
			mimeType: 'application/pdf',
			data: Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])
		});
		await createAnnotation(libraryId, att.id, {
			page: 1,
			type: 'note',
			rects: [{ x: 0.1, y: 0.1, w: 0.02, h: 0.02 }],
			comment: 'annotation-only-keyword'
		});

		const hits = async (q: string) => (await listReferences(libraryId, { search: q })).rows;
		for (const q of [
			'Zebra', // author (name)
			'rare', // journal
			'unique-doi', // DOI
			'1999', // year
			'inproceedings', // entry type (category)
			'searchprobe-tag', // tag name
			'Searchprobe Shelf', // collection name
			'quuxmark', // extra field value
			'annotation-only-keyword', // annotation comment
			'quux-figure', // attachment filename
			'quasar' // case-insensitive author fragment
		]) {
			expect(
				(await hits(q)).map((r) => r.id),
				`search "${q}"`
			).toContain(ref.id);
		}
		// A term that appears nowhere must not match.
		expect(await hits('definitely-not-present-zzz')).toEqual([]);

		await deleteReference(libraryId, ref.id);
		await deleteCollection(libraryId, col.id);
		await deleteTag(libraryId, tag.id);
	});

	it('enforces unique citation keys per library', async () => {
		const created = await createReference(libraryId, { citationKey: 'test:dupe' });
		let error: unknown = null;
		try {
			await createReference(libraryId, { citationKey: 'test:dupe' });
		} catch (err) {
			error = err;
		}
		expect(isUniqueViolation(error)).toBe(true);
		await deleteReference(libraryId, created.id);
	});
});

describe('tags', () => {
	it('assigns tags to references and lists them', async () => {
		const tagA = await createTag(libraryId, { name: 'test-tag-a' });
		const tagB = await createTag(libraryId, { name: 'test-tag-b', color: '#ff0000' });
		const ref = await createReference(libraryId, { citationKey: 'test:tagged' });

		await updateReference(libraryId, ref.id, { tagIds: [tagA.id, tagB.id] });
		const withTags = await getReference(libraryId, ref.id);
		expect(withTags?.tags).toHaveLength(2);

		const all = await listTags(libraryId);
		expect(all.map((t) => t.name)).toContain('test-tag-a');

		expect(await deleteTag(libraryId, tagA.id)).toBe(true);
		const afterDelete = await getReference(libraryId, ref.id);
		expect(afterDelete?.tags).toHaveLength(1);

		await deleteReference(libraryId, ref.id);
		await deleteTag(libraryId, tagB.id);
	});
});

describe('collections', () => {
	it('supports a tree and reference membership', async () => {
		const ref = await createReference(libraryId, { citationKey: 'test:collected' });
		const parent = await createCollection(libraryId, { name: 'Folder A' });
		const child = await createCollection(libraryId, { name: 'Sub', parentId: parent.id });

		const all = await listCollections(libraryId);
		expect(all.map((c) => c.id)).toContain(child.id);

		expect(await addReferenceToCollection(libraryId, parent.id, ref.id)).toBe(true);
		// Re-adding is a no-op, not an error.
		expect(await addReferenceToCollection(libraryId, parent.id, ref.id)).toBe(false);

		const members = await listCollectionReferences(libraryId, parent.id);
		expect(members).toHaveLength(1);
		expect(members[0]?.reference.citationKey).toBe('test:collected');

		expect(await removeReferenceFromCollection(libraryId, parent.id, ref.id)).toBe(true);
		expect(await removeReferenceFromCollection(libraryId, parent.id, ref.id)).toBe(false);

		// Deleting the parent cascades to the subtree.
		expect(await deleteCollection(libraryId, parent.id)).toBe(true);
		const remaining = await listCollections(libraryId);
		expect(remaining.map((c) => c.id)).not.toContain(child.id);

		await deleteReference(libraryId, ref.id);
	});
});

describe('attachments', () => {
	it('dedupes identical content and keeps blobs until the last row goes', async () => {
		const refA = await createReference(libraryId, { citationKey: 'test:attach-a' });
		const refB = await createReference(libraryId, { citationKey: 'test:attach-b' });
		const content = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4

		const rowA = await uploadAttachment(libraryId, refA.id, {
			filename: 'paper.pdf',
			mimeType: 'application/pdf',
			data: content
		});
		const rowB = await uploadAttachment(libraryId, refB.id, {
			filename: 'paper-copy.pdf',
			mimeType: 'application/pdf',
			data: content
		});

		// Same bytes -> same blob key (content-hash dedupe).
		expect(rowA.contentHash).toBe(rowB.contentHash);
		expect(rowA.storageKey).toBe(rowB.storageKey);

		const downloaded = await getAttachmentForDownload(rowA.id, libraryId);
		expect(downloaded?.data).toEqual(content);

		// Deleting one row keeps the blob while another row references it.
		expect(await deleteAttachment(libraryId, rowA.id)).toBe(true);
		const stillThere = await getAttachmentForDownload(rowB.id, libraryId);
		expect(stillThere?.data).toEqual(content);

		// Last row gone -> blob removed.
		expect(await deleteAttachment(libraryId, rowB.id)).toBe(true);
		expect(await getAttachmentForDownload(rowB.id, libraryId)).toBeNull();

		const listed = await listAttachments(libraryId, refA.id);
		expect(listed).toHaveLength(0);

		await deleteReference(libraryId, refA.id);
		await deleteReference(libraryId, refB.id);
	});

	it('enforces env-configured size and MIME-type limits', async () => {
		const ref = await createReference(libraryId, { citationKey: 'test:limits' });
		const content = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
		const savedMax = process.env.ATTACHMENT_MAX_BYTES;
		const savedTypes = process.env.ATTACHMENT_ALLOWED_MIME_TYPES;
		try {
			// Default: no allowlist, 50 MB cap.
			delete process.env.ATTACHMENT_MAX_BYTES;
			delete process.env.ATTACHMENT_ALLOWED_MIME_TYPES;
			expect(attachmentLimits().allowedMimeTypes).toBeNull();
			expect(attachmentLimits().maxBytes).toBe(50 * 1024 * 1024);

			// Size cap.
			process.env.ATTACHMENT_MAX_BYTES = '4';
			await expect(
				uploadAttachment(libraryId, ref.id, { filename: 'big.bin', data: content })
			).rejects.toThrow(AttachmentTooLargeError);

			// MIME allowlist (case-insensitive); unknown/missing types rejected.
			delete process.env.ATTACHMENT_MAX_BYTES;
			process.env.ATTACHMENT_ALLOWED_MIME_TYPES = 'application/pdf, text/plain';
			await expect(
				uploadAttachment(libraryId, ref.id, {
					filename: 'notes.txt',
					mimeType: 'TEXT/PLAIN',
					data: content
				})
			).resolves.toBeTruthy();
			await expect(
				uploadAttachment(libraryId, ref.id, {
					filename: 'pic.png',
					mimeType: 'image/png',
					data: content
				})
			).rejects.toThrow(AttachmentTypeNotAllowedError);
			await expect(
				uploadAttachment(libraryId, ref.id, { filename: 'no-type', data: content })
			).rejects.toThrow(AttachmentTypeNotAllowedError);

			// Invalid max falls back to the default.
			process.env.ATTACHMENT_MAX_BYTES = 'not-a-number';
			expect(attachmentLimits().maxBytes).toBe(50 * 1024 * 1024);
		} finally {
			if (savedMax === undefined) delete process.env.ATTACHMENT_MAX_BYTES;
			else process.env.ATTACHMENT_MAX_BYTES = savedMax;
			if (savedTypes === undefined) delete process.env.ATTACHMENT_ALLOWED_MIME_TYPES;
			else process.env.ATTACHMENT_ALLOWED_MIME_TYPES = savedTypes;
		}
		await deleteReference(libraryId, ref.id);
	});
});

describe('annotations', () => {
	it('creates, lists, edits and deletes annotations scoped to the library', async () => {
		const ref = await createReference(libraryId, { citationKey: 'test:annotated' });
		const att = await uploadAttachment(libraryId, ref.id, {
			filename: 'annotated.pdf',
			mimeType: 'application/pdf',
			data: Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])
		});

		const created = await createAnnotation(libraryId, att.id, {
			page: 1,
			type: 'highlight',
			rects: [{ x: 0.1, y: 0.2, w: 0.4, h: 0.03 }],
			excerpt: 'highlighted words',
			comment: 'first pass'
		});
		expect(created.excerpt).toBe('highlighted words');
		expect((await listAnnotations(libraryId, att.id)).map((a) => a.id)).toContain(created.id);

		const edited = await updateAnnotation(libraryId, att.id, created.id, { comment: 'revised' });
		expect(edited.comment).toBe('revised');

		await expect(
			updateAnnotation(libraryId, att.id, '00000000-0000-0000-0000-000000000000', { comment: 'x' })
		).rejects.toThrow(AnnotationNotFoundError);

		expect(await deleteAnnotation(libraryId, att.id, created.id)).toBe(true);
		expect(await listAnnotations(libraryId, att.id)).toHaveLength(0);

		await deleteReference(libraryId, ref.id);
	});
});

describe('delta (change_log)', () => {
	it('returns changes in version order and supports incremental pulls', async () => {
		const baseline = await currentVersion(libraryId);
		expect(baseline).toBeGreaterThanOrEqual(1); // library creation is logged

		const ref = await createReference(libraryId, { citationKey: 'test:delta' });
		const afterCreate = await currentVersion(libraryId);
		expect(afterCreate).toBeGreaterThan(baseline);

		const changes = await getChanges(libraryId, baseline);
		expect(changes.length).toBeGreaterThanOrEqual(1);
		// Version order is monotonic.
		const ids = changes.map((change) => change.id);
		expect(ids).toEqual([...ids].sort((a, b) => a - b));
		expect(changes.some((change) => change.entityId === ref.id && change.op === 'create')).toBe(
			true
		);

		// Incremental pull from the latest version is empty.
		const latest = await currentVersion(libraryId);
		expect(await getChanges(libraryId, latest)).toHaveLength(0);

		await deleteReference(libraryId, ref.id);
	});
});

describe('reference lifecycle: add / edit / remove', () => {
	it('adds a reference with every editable group', async () => {
		const [tagA, tagB] = await Promise.all([
			createTag(libraryId, { name: 'lc:systematic' }),
			createTag(libraryId, { name: 'lc:open-access' })
		]);
		const col = await createCollection(libraryId, { name: 'Lifecycle' });

		const created = await createReference(libraryId, {
			citationKey: 'lc:add2026',
			entryType: 'article',
			title: 'Lifecycle add',
			authors: ['H Deng', 'Y Liu'],
			year: 2026,
			journal: 'J Testing',
			doi: '10.9999/lc.add',
			keywords: 'lc',
			extra: { custom: 'one' },
			tagIds: [tagA.id, tagB.id]
		});
		await addReferenceToCollection(libraryId, col.id, created.id);

		const fetched = await getReference(libraryId, created.id);
		expect(fetched?.authors).toEqual(['H Deng', 'Y Liu']);
		expect(fetched?.extra).toEqual({ custom: 'one' });
		expect((fetched?.tags ?? []).map((t) => t.name).sort()).toEqual([
			'lc:open-access',
			'lc:systematic'
		]);
		expect(
			(await listCollectionReferences(libraryId, col.id)).map((r) => r.reference.id)
		).toContain(created.id);
	});

	it('edits each editable group independently', async () => {
		const [tagA, tagB, tagC] = await Promise.all([
			createTag(libraryId, { name: 'lc:edit-a' }),
			createTag(libraryId, { name: 'lc:edit-b' }),
			createTag(libraryId, { name: 'lc:edit-c' })
		]);
		const created = await createReference(libraryId, {
			citationKey: 'lc:edit2026',
			title: 'Lifecycle edit',
			authors: ['A One'],
			year: 2020,
			extra: { old: 'x' },
			tagIds: [tagA.id, tagB.id]
		});

		// metadata fields
		let edited = await updateReference(libraryId, created.id, {
			year: 2021,
			journal: 'J Edited',
			doi: '10.9999/lc.edit'
		});
		expect(edited?.year).toBe(2021);
		expect(edited?.journal).toBe('J Edited');

		// authors replace
		edited = await updateReference(libraryId, created.id, { authors: ['B Two'] });
		expect(edited?.authors).toEqual(['B Two']);

		// extra replace + key rename in one patch
		edited = await updateReference(libraryId, created.id, {
			extra: { new: 'y' },
			citationKey: 'lc:edit2026v2'
		});
		expect(edited?.extra).toEqual({ new: 'y' });
		expect(edited?.citationKey).toBe('lc:edit2026v2');

		// tag assignment replace: drop B, add C
		await updateReference(libraryId, created.id, { tagIds: [tagA.id, tagC.id] });
		const retagged = await getReference(libraryId, created.id);
		expect((retagged?.tags ?? []).map((t) => t.name).sort()).toEqual(['lc:edit-a', 'lc:edit-c']);

		// collection membership add then remove
		const col = await createCollection(libraryId, { name: 'Lifecycle edit' });
		await addReferenceToCollection(libraryId, col.id, created.id);
		expect(
			(await listCollectionReferences(libraryId, col.id)).map((r) => r.reference.id)
		).toContain(created.id);
		await removeReferenceFromCollection(libraryId, col.id, created.id);
		expect(
			(await listCollectionReferences(libraryId, col.id)).map((r) => r.reference.id)
		).not.toContain(created.id);

		await deleteReference(libraryId, created.id);
		await deleteCollection(libraryId, col.id);
		await Promise.all([
			deleteTag(libraryId, tagA.id),
			deleteTag(libraryId, tagB.id),
			deleteTag(libraryId, tagC.id)
		]);
	});

	it('rejects an edit that collides with another citation key', async () => {
		const a = await createReference(libraryId, { citationKey: 'lc:collide-a', title: 'A' });
		const b = await createReference(libraryId, { citationKey: 'lc:collide-b', title: 'B' });
		await expect(
			updateReference(libraryId, a.id, { citationKey: 'lc:collide-b' })
		).rejects.toThrow();
		expect(isUniqueViolation).toBeTypeOf('function');
		await deleteReference(libraryId, a.id);
		await deleteReference(libraryId, b.id);
	});

	it('removes a reference and cascades memberships and tag links', async () => {
		const tag = await createTag(libraryId, { name: 'lc:del' });
		const col = await createCollection(libraryId, { name: 'Lifecycle del' });
		const created = await createReference(libraryId, {
			citationKey: 'lc:del2026',
			title: 'Lifecycle delete',
			tagIds: [tag.id]
		});
		await addReferenceToCollection(libraryId, col.id, created.id);

		expect(await deleteReference(libraryId, created.id)).toBe(true);
		expect(await deleteReference(libraryId, created.id)).toBe(false);
		expect(await getReference(libraryId, created.id)).toBeNull();
		expect(
			(await listCollectionReferences(libraryId, col.id)).map((r) => r.reference.id)
		).not.toContain(created.id);
		const after = await getReference(libraryId, created.id);
		expect(after).toBeNull();

		// delete is recorded in the delta log
		const changes = await getChanges(libraryId, 0);
		expect(
			changes.some(
				(c) => c.entityType === 'reference' && c.entityId === created.id && c.op === 'delete'
			)
		).toBe(true);

		await deleteCollection(libraryId, col.id);
		await deleteTag(libraryId, tag.id);
	});
});

describe('extension device connect', () => {
	it('polls pending until approval, mints the PAT exactly once', async () => {
		const { code } = await startDeviceChallenge('https://pergamum.example');
		expect(await pollDeviceChallenge(code)).toEqual({ status: 'pending' });

		await expect(approveDeviceChallenge(code, 'no-such-user')).rejects.toThrow(); // FK rejects
		expect(await approveDeviceChallenge(code, TEST_USER_ID)).toBe(true);
		expect(await approveDeviceChallenge(code, TEST_USER_ID)).toBe(false); // spent

		const first = await pollDeviceChallenge(code);
		expect(first.status).toBe('approved');
		expect(first.pat?.startsWith('pgt_')).toBe(true);
		expect(await pollDeviceChallenge(code)).toEqual({ status: 'pending' }); // consumed
	});
});

describe('library invites', () => {
	const INVITER_ID = 'pergamum-test-inviter';
	const INVITEE_ID = 'pergamum-test-invitee';
	const INVITEE_EMAIL = 'pergamum-test-invitee@example.invalid';
	let inviteLibraryId: string;

	beforeAll(async () => {
		for (const [id, name] of [
			[INVITER_ID, 'Invite Owner'],
			[INVITEE_ID, 'Invite Recipient']
		] as const) {
			await db
				.insert(user)
				.values({ id, name, email: `${id}@example.invalid`, emailVerified: true })
				.onConflictDoNothing();
		}
		const lib = await getOrCreateDefaultLibrary(INVITER_ID, 'Invite Library');
		inviteLibraryId = lib.id;
		// Robustness: wipe leftovers from a previously-crashed run so counts are exact.
		await db.delete(libraryInvite).where(eq(libraryInvite.libraryId, inviteLibraryId));
		await db
			.delete(libraryMember)
			.where(
				and(eq(libraryMember.libraryId, inviteLibraryId), eq(libraryMember.userId, INVITEE_ID))
			);
	});

	afterAll(async () => {
		// Cascade: invitee membership + inviter -> library -> invites.
		for (const id of [INVITEE_ID, INVITER_ID]) {
			await db.delete(user).where(eq(user.id, id));
		}
	});

	it('isAdmin parses PERGAMUM_ADMIN_EMAILS (unset, case-insensitive match, non-match)', () => {
		const saved = process.env.PERGAMUM_ADMIN_EMAILS;
		try {
			delete process.env.PERGAMUM_ADMIN_EMAILS;
			expect(isAdmin('admin@example.com')).toBe(false);
			expect(isAdmin(null)).toBe(false);
			expect(isAdmin(undefined)).toBe(false);

			process.env.PERGAMUM_ADMIN_EMAILS = '  Admin@Example.COM , other@example.com';
			expect(isAdmin('admin@example.com')).toBe(true);
			expect(isAdmin('ADMIN@example.com')).toBe(true);
			expect(isAdmin('admin@example.com ')).toBe(true);
			expect(isAdmin('someone@example.com')).toBe(false);

			process.env.PERGAMUM_ADMIN_EMAILS = '   ';
			expect(isAdmin('admin@example.com')).toBe(false);
		} finally {
			if (saved === undefined) delete process.env.PERGAMUM_ADMIN_EMAILS;
			else process.env.PERGAMUM_ADMIN_EMAILS = saved;
		}
	});

	it('createInvite stores only the hash, never the plaintext token', async () => {
		const { invite, token } = await createInvite(inviteLibraryId, INVITER_ID, {
			email: 'Claimant@Example.Invalid',
			role: 'editor'
		});
		expect(token).toMatch(/^[0-9a-f]{64}$/);
		expect(invite).not.toHaveProperty('tokenHash');
		expect(invite.email).toBe('claimant@example.invalid'); // stored lowercased
		expect(invite.role).toBe('editor');
		expect(invite.acceptedAt).toBeNull();
		expect(invite.expiresAt.getTime()).toBeGreaterThan(Date.now()); // ~7 days out

		const [row] = await db.select().from(libraryInvite).where(eq(libraryInvite.id, invite.id));
		expect(row?.tokenHash).toBe(hashInviteToken(token));
		expect(row?.tokenHash).not.toBe(token);
		expect(row?.tokenHash).toHaveLength(64);

		// Role defaults to viewer; listings never expose tokenHash.
		const { invite: defaulted } = await createInvite(inviteLibraryId, INVITER_ID, {
			email: 'default-role@example.invalid'
		});
		expect(defaulted.role).toBe('viewer');
		const listed = await listInvites(inviteLibraryId);
		expect(listed.length).toBeGreaterThanOrEqual(2);
		expect(listed.every((entry) => !('tokenHash' in entry))).toBe(true);
	});

	it('claim by a different email does nothing', async () => {
		await createInvite(inviteLibraryId, INVITER_ID, {
			email: 'someone-else@example.invalid',
			role: 'editor'
		});
		expect(await claimInvitesForUser(INVITEE_ID, INVITEE_EMAIL)).toBe(0);
		const members = await db
			.select()
			.from(libraryMember)
			.where(
				and(eq(libraryMember.libraryId, inviteLibraryId), eq(libraryMember.userId, INVITEE_ID))
			);
		expect(members).toHaveLength(0);
	});

	it('an expired invite does not claim', async () => {
		await db.insert(libraryInvite).values({
			libraryId: inviteLibraryId,
			email: INVITEE_EMAIL,
			role: 'editor',
			tokenHash: hashInviteToken(`expired-${Date.now()}`),
			createdBy: INVITER_ID,
			expiresAt: new Date(Date.now() - 60_000)
		});
		expect(await claimInvitesForUser(INVITEE_ID, INVITEE_EMAIL)).toBe(0);
		const members = await db
			.select()
			.from(libraryMember)
			.where(
				and(eq(libraryMember.libraryId, inviteLibraryId), eq(libraryMember.userId, INVITEE_ID))
			);
		expect(members).toHaveLength(0);
	});

	it('claimInvitesForUser adds membership with the invited role and marks accepted', async () => {
		const { invite } = await createInvite(inviteLibraryId, INVITER_ID, {
			email: INVITEE_EMAIL,
			role: 'editor'
		});
		expect(await claimInvitesForUser(INVITEE_ID, INVITEE_EMAIL)).toBe(1);

		const members = await db
			.select()
			.from(libraryMember)
			.where(
				and(eq(libraryMember.libraryId, inviteLibraryId), eq(libraryMember.userId, INVITEE_ID))
			);
		expect(members).toHaveLength(1);
		expect(members[0]?.role).toBe('editor');

		const [accepted] = await db.select().from(libraryInvite).where(eq(libraryInvite.id, invite.id));
		expect(accepted?.acceptedAt).not.toBeNull();

		// The membership now resolves with the invited role.
		const access = await resolveLibraryAccess({ id: INVITEE_ID }, inviteLibraryId);
		expect(access.role).toBe('editor');
	});

	it('a second claim is idempotent — no duplicate membership', async () => {
		expect(await claimInvitesForUser(INVITEE_ID, INVITEE_EMAIL)).toBe(0);
		const members = await db
			.select()
			.from(libraryMember)
			.where(
				and(eq(libraryMember.libraryId, inviteLibraryId), eq(libraryMember.userId, INVITEE_ID))
			);
		expect(members).toHaveLength(1);
	});

	it('revokeInvite deletes only within the scoped library', async () => {
		const { invite } = await createInvite(inviteLibraryId, INVITER_ID, {
			email: 'revoke-me@example.invalid'
		});
		expect(await revokeInvite('00000000-0000-0000-0000-000000000000', invite.id)).toBe(false);
		expect(await revokeInvite(inviteLibraryId, invite.id)).toBe(true);
		expect(await revokeInvite(inviteLibraryId, invite.id)).toBe(false);
		expect(await revokeInvite(inviteLibraryId, '00000000-0000-0000-0000-000000000000')).toBe(false);
	});
});

describe('library members', () => {
	const MEM_OWNER_ID = 'pergamum-test-members-owner';
	const MEM_SECOND_ID = 'pergamum-test-members-second';
	let membersLibraryId: string;

	beforeAll(async () => {
		for (const [id, name] of [
			[MEM_OWNER_ID, 'Members Owner'],
			[MEM_SECOND_ID, 'Members Second']
		] as const) {
			await db
				.insert(user)
				.values({ id, name, email: `${id}@example.invalid`, emailVerified: true })
				.onConflictDoNothing();
		}
		const lib = await getOrCreateDefaultLibrary(MEM_OWNER_ID, 'Members Library');
		membersLibraryId = lib.id;
		// Robustness: wipe leftovers from a previously-crashed run so counts are exact.
		await db.delete(libraryMember).where(eq(libraryMember.libraryId, membersLibraryId));
		await db
			.insert(libraryMember)
			.values({ libraryId: membersLibraryId, userId: MEM_OWNER_ID, role: 'owner' });
		await db
			.insert(libraryMember)
			.values({ libraryId: membersLibraryId, userId: MEM_SECOND_ID, role: 'viewer' });
	});

	afterAll(async () => {
		// Cascade: user -> library + library_member rows.
		for (const id of [MEM_OWNER_ID, MEM_SECOND_ID]) {
			await db.delete(user).where(eq(user.id, id));
		}
	});

	it('lists members with joined user info, oldest first, including self', async () => {
		const members = await listMembers(membersLibraryId);
		expect(members.map((m) => m.userId).sort()).toEqual([MEM_OWNER_ID, MEM_SECOND_ID].sort());
		// Owner membership was created first -> ordered by createdAt asc.
		expect(members[0]?.userId).toBe(MEM_OWNER_ID);
		const self = members.find((m) => m.userId === MEM_OWNER_ID);
		expect(self?.role).toBe('owner');
		expect(self?.name).toBe('Members Owner');
		expect(self?.email).toBe(`${MEM_OWNER_ID}@example.invalid`);
		expect(self?.createdAt).toBeInstanceOf(Date);
	});

	it('setMemberRole changes a member role and reports false for non-members', async () => {
		expect(await setMemberRole(membersLibraryId, MEM_SECOND_ID, 'editor')).toBe(true);
		expect(
			(await listMembers(membersLibraryId)).find((m) => m.userId === MEM_SECOND_ID)?.role
		).toBe('editor');
		expect(await setMemberRole(membersLibraryId, MEM_SECOND_ID, 'viewer')).toBe(true);
		expect(
			(await listMembers(membersLibraryId)).find((m) => m.userId === MEM_SECOND_ID)?.role
		).toBe('viewer');

		// No membership row -> false, not an error.
		expect(await setMemberRole(membersLibraryId, 'no-such-member', 'editor')).toBe(false);
		// 'owner' can never be granted through this path.
		await expect(
			setMemberRole(membersLibraryId, MEM_SECOND_ID, 'owner' as 'editor')
		).rejects.toThrow('cannot promote via setMemberRole');
	});

	it('demoting the only owner throws LastOwnerError', async () => {
		const ownerCount = (await listMembers(membersLibraryId)).filter((m) => m.role === 'owner');
		expect(ownerCount).toHaveLength(1);
		await expect(setMemberRole(membersLibraryId, MEM_OWNER_ID, 'editor')).rejects.toThrow(
			LastOwnerError
		);
		await expect(setMemberRole(membersLibraryId, MEM_OWNER_ID, 'editor')).rejects.toThrow(
			'cannot demote the last owner'
		);
		// Owner is unchanged after the failed demotion.
		expect((await listMembers(membersLibraryId)).find((m) => m.userId === MEM_OWNER_ID)?.role).toBe(
			'owner'
		);
	});

	it('removing the only owner throws LastOwnerError; removing a non-member returns false', async () => {
		await expect(removeMember(membersLibraryId, MEM_OWNER_ID)).rejects.toThrow(LastOwnerError);
		await expect(removeMember(membersLibraryId, MEM_OWNER_ID)).rejects.toThrow(
			'cannot remove the last owner'
		);
		expect(await removeMember(membersLibraryId, 'no-such-member')).toBe(false);
		// Owner still present after the refused removal.
		expect(await listMembers(membersLibraryId)).toHaveLength(2);
	});
});

describe('api token scoping', () => {
	// Tokens are minted for TEST_USER_ID against its own library; the file-level
	// afterAll deletes that user, which cascades to every api_token row. The
	// explicit wipe below is belt-and-braces so a crashed run cannot leak rows.
	afterAll(async () => {
		await db.delete(apiToken).where(eq(apiToken.userId, TEST_USER_ID));
	});

	it('persists libraryId + maxRole through createToken and verifyToken', async () => {
		const created = await createToken(TEST_USER_ID, 'scoped-token', {
			libraryId,
			maxRole: 'viewer'
		});
		const verified = await verifyToken(created.plaintext);
		expect(verified).not.toBeNull();
		expect(verified?.id).toBe(created.id);
		expect(verified?.userId).toBe(TEST_USER_ID);
		expect(verified?.libraryId).toBe(libraryId);
		expect(verified?.maxRole).toBe('viewer');
		expect(verified?.scope).toBe('full');

		// Verification still records usage.
		const [row] = await db.select().from(apiToken).where(eq(apiToken.id, created.id));
		expect(row?.lastUsedAt).not.toBeNull();

		// Listings expose the scoping (and never the hash).
		const listed = await listTokens(TEST_USER_ID);
		const summary = listed.find((t) => t.id === created.id);
		expect(summary?.libraryId).toBe(libraryId);
		expect(summary?.maxRole).toBe('viewer');
		expect(summary).not.toHaveProperty('tokenHash');

		await db.delete(apiToken).where(eq(apiToken.id, created.id));
	});

	it('keeps a legacy token unrestricted: libraryId null, maxRole full', async () => {
		const created = await createToken(TEST_USER_ID, 'legacy-token');
		const verified = await verifyToken(created.plaintext);
		expect(verified?.libraryId).toBeNull();
		expect(verified?.maxRole).toBe('full');

		const summary = (await listTokens(TEST_USER_ID)).find((t) => t.id === created.id);
		expect(summary?.libraryId).toBeNull();
		expect(summary?.maxRole).toBe('full');

		await db.delete(apiToken).where(eq(apiToken.id, created.id));
	});

	it('stores an explicit maxRole alongside the library pin', async () => {
		const created = await createToken(TEST_USER_ID, 'editor-token', {
			libraryId,
			maxRole: 'editor'
		});
		const verified = await verifyToken(created.plaintext);
		expect(verified?.libraryId).toBe(libraryId);
		expect(verified?.maxRole).toBe('editor');

		await db.delete(apiToken).where(eq(apiToken.id, created.id));
	});
});
