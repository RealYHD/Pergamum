/**
 * Pergamum app schema (Phase 2).
 *
 * Conventions:
 * - UUID PKs with DB-side gen_random_uuid() defaults; Better Auth tables keep
 *   their text ids (library.owner_id references user.id).
 * - Every mutation writes a change_log row (D7: server-authoritative sync,
 *   versioned changelog, clients pull deltas — change_log.id IS the version).
 * - Reference keeps BibTeX-derived fields as explicit columns plus an `extra`
 *   jsonb bag for arbitrary key/value fields (plan: "BibTeX-derived fields +
 *   arbitrary key/value").
 * - FTS: generated tsvector over title/abstract/citation_key/keywords + GIN.
 */
import { sql, relations } from 'drizzle-orm';
import {
	bigint,
	bigserial,
	customType,
	type AnyPgColumn,
	boolean,
	index,
	integer,
	jsonb,
	primaryKey,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';
import { user } from './auth-schema.js';

// drizzle-orm 0.45's pg-core does not export a tsvector column type;
// customType covers it (generated column + GIN index below).
const tsvector = customType<{ data: string }>({
	dataType() {
		return 'tsvector';
	}
});

export const library = pgTable('library', {
	id: uuid('id').primaryKey().defaultRandom(),
	name: text('name').notNull(),
	ownerId: text('owner_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	createdAt: timestamp('created_at').defaultNow().notNull(),
	updatedAt: timestamp('updated_at')
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull()
});

/**
 * Library membership (multi-user tenancy, Phase 1): access is resolved via
 * this table (resolveLibraryAccess / requireRole), while `library.owner_id`
 * stays the single-owner column for back-compat. `role` drives permissions:
 * owner > editor > viewer.
 */
export const libraryMember = pgTable(
	'library_member',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		libraryId: uuid('library_id')
			.notNull()
			.references(() => library.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		role: text('role', { enum: ['owner', 'editor', 'viewer'] })
			.notNull()
			.default('viewer'),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(table) => [
		uniqueIndex('library_member_library_user_idx').on(table.libraryId, table.userId),
		index('library_member_user_idx').on(table.userId),
		index('library_member_library_idx').on(table.libraryId)
	]
);

/**
 * Library invites (Phase 2): an owner invites by email; the invitee's next
 * authenticated request auto-claims membership (claimInvitesForUser in
 * hooks.server.ts). Only the sha256 hash of the token is stored — the
 * plaintext is returned once at creation. Invites can never carry 'owner'.
 */
export const libraryInvite = pgTable(
	'library_invite',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		libraryId: uuid('library_id')
			.notNull()
			.references(() => library.id, { onDelete: 'cascade' }),
		email: text('email').notNull(),
		role: text('role', { enum: ['editor', 'viewer'] })
			.notNull()
			.default('viewer'),
		tokenHash: text('token_hash').notNull(),
		createdBy: text('created_by')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		expiresAt: timestamp('expires_at').notNull(),
		acceptedAt: timestamp('accepted_at'),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(table) => [
		uniqueIndex('library_invite_token_hash_idx').on(table.tokenHash),
		index('library_invite_library_idx').on(table.libraryId),
		index('library_invite_email_idx').on(table.email)
	]
);

export const reference = pgTable(
	'reference',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		libraryId: uuid('library_id')
			.notNull()
			.references(() => library.id, { onDelete: 'cascade' }),
		citationKey: text('citation_key').notNull(),
		entryType: text('entry_type').notNull().default('misc'),
		// BibTeX-derived fields
		title: text('title'),
		authors: jsonb('authors')
			.$type<string[]>()
			.default(sql`'[]'::jsonb`)
			.notNull(),
		year: integer('year'),
		date: text('date'),
		journal: text('journal'),
		booktitle: text('booktitle'),
		publisher: text('publisher'),
		volume: text('volume'),
		issue: text('issue'),
		pages: text('pages'),
		edition: text('edition'),
		doi: text('doi'),
		url: text('url'),
		isbn: text('isbn'),
		issn: text('issn'),
		abstract: text('abstract'),
		keywords: text('keywords'),
		language: text('language'),
		// Arbitrary key/value fields (unknown BibTeX fields, user-added data)
		extra: jsonb('extra')
			.$type<Record<string, string>>()
			.default(sql`'{}'::jsonb`)
			.notNull(),
		// Full-text search (generated column; see GIN index below). Covers
		// every reference field; related tables (tags, collections,
		// annotations, attachments) are matched query-side in
		// listReferences — a generated column cannot join.
		searchVector: tsvector('search_vector').generatedAlwaysAs(
			sql`to_tsvector('english', coalesce(title, ' ') || ' ' || coalesce(abstract, ' ') || ' ' || coalesce(citation_key, ' ') || ' ' || coalesce(keywords, ' ') || ' ' || coalesce(authors::text, ' ') || ' ' || coalesce(journal, ' ') || ' ' || coalesce(booktitle, ' ') || ' ' || coalesce(publisher, ' ') || ' ' || coalesce(entry_type, ' ') || ' ' || coalesce(doi, ' ') || ' ' || coalesce(isbn, ' ') || ' ' || coalesce(issn, ' ') || ' ' || coalesce(language, ' ') || ' ' || coalesce(date, ' ') || ' ' || coalesce(volume, ' ') || ' ' || coalesce(issue, ' ') || ' ' || coalesce(pages, ' ') || ' ' || coalesce(year::text, ' ') || ' ' || coalesce(url, ' '))`
		),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at')
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [
		uniqueIndex('reference_library_citation_key_idx').on(table.libraryId, table.citationKey),
		index('reference_library_idx').on(table.libraryId),
		index('reference_search_idx').using('gin', table.searchVector)
	]
);

export const collection = pgTable(
	'collection',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		libraryId: uuid('library_id')
			.notNull()
			.references(() => library.id, { onDelete: 'cascade' }),
		// Tree structure: null = top level; cascade deletes the subtree.
		parentId: uuid('parent_id').references((): AnyPgColumn => collection.id, {
			onDelete: 'cascade'
		}),
		name: text('name').notNull(),
		position: integer('position').notNull().default(0),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at')
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [
		uniqueIndex('collection_library_name_idx').on(table.libraryId, table.name),
		index('collection_library_idx').on(table.libraryId)
	]
);

export const collectionReference = pgTable(
	'collection_reference',
	{
		collectionId: uuid('collection_id')
			.notNull()
			.references(() => collection.id, { onDelete: 'cascade' }),
		referenceId: uuid('reference_id')
			.notNull()
			.references(() => reference.id, { onDelete: 'cascade' }),
		addedAt: timestamp('added_at').defaultNow().notNull()
	},
	(table) => [primaryKey({ columns: [table.collectionId, table.referenceId] })]
);

export const tag = pgTable(
	'tag',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		libraryId: uuid('library_id')
			.notNull()
			.references(() => library.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		color: text('color'),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at')
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [uniqueIndex('tag_library_name_idx').on(table.libraryId, table.name)]
);

export const referenceTag = pgTable(
	'reference_tag',
	{
		referenceId: uuid('reference_id')
			.notNull()
			.references(() => reference.id, { onDelete: 'cascade' }),
		tagId: uuid('tag_id')
			.notNull()
			.references(() => tag.id, { onDelete: 'cascade' })
	},
	(table) => [primaryKey({ columns: [table.referenceId, table.tagId] })]
);

export const attachment = pgTable(
	'attachment',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		referenceId: uuid('reference_id')
			.notNull()
			.references(() => reference.id, { onDelete: 'cascade' }),
		filename: text('filename').notNull(),
		mimeType: text('mime_type'),
		sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
		// sha256 hex of the content — storage layer dedupes blobs by hash.
		contentHash: text('content_hash').notNull(),
		// Key inside the storage abstraction (local filesystem for dev).
		storageKey: text('storage_key').notNull(),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at')
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [
		index('attachment_reference_idx').on(table.referenceId),
		index('attachment_content_hash_idx').on(table.contentHash)
	]
);

/**
 * PDF annotations (phase 1): stored server-side, never baked into the PDF
 * bytes — the original attachment stays pristine and hash-deduped.
 * Geometry is normalized (0..1) in page space, top-left origin, so renders
 * are resolution-independent. Export (annotated PDF / XFDF) is phase 2.
 */
export const annotation = pgTable(
	'annotation',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		attachmentId: uuid('attachment_id')
			.notNull()
			.references(() => attachment.id, { onDelete: 'cascade' }),
		page: integer('page').notNull(),
		type: text('type', { enum: ['highlight', 'note'] }).notNull(),
		rects: jsonb('rects').$type<Array<{ x: number; y: number; w: number; h: number }>>().notNull(),
		excerpt: text('excerpt').notNull().default(''),
		comment: text('comment').notNull().default(''),
		color: text('color').notNull().default('#facc15'),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		updatedAt: timestamp('updated_at')
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull()
	},
	(table) => [index('annotation_attachment_idx').on(table.attachmentId)]
);

export type AnnotationRow = typeof annotation.$inferSelect;

/**
 * Versioned changelog (D7). `id` is the monotonic version: the delta endpoint
 * returns all rows with id > ?since. payload = new row state (null for delete).
 */
export const changeLog = pgTable(
	'change_log',
	{
		id: bigserial('id', { mode: 'number' }).primaryKey(),
		libraryId: uuid('library_id')
			.notNull()
			.references(() => library.id, { onDelete: 'cascade' }),
		entityType: text('entity_type').notNull(),
		entityId: text('entity_id').notNull(),
		op: text('op').notNull(),
		payload: jsonb('payload'),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(table) => [index('change_log_library_idx').on(table.libraryId)]
);

export const libraryRelations = relations(library, ({ many }) => ({
	references: many(reference),
	collections: many(collection),
	tags: many(tag),
	changeLog: many(changeLog)
}));

export const referenceRelations = relations(reference, ({ one, many }) => ({
	library: one(library, {
		fields: [reference.libraryId],
		references: [library.id]
	}),
	attachments: many(attachment),
	tags: many(referenceTag),
	collections: many(collectionReference)
}));

export const collectionRelations = relations(collection, ({ one, many }) => ({
	library: one(library, {
		fields: [collection.libraryId],
		references: [library.id]
	}),
	parent: one(collection, {
		fields: [collection.parentId],
		references: [collection.id],
		relationName: 'collectionParent'
	}),
	children: many(collection, { relationName: 'collectionParent' }),
	references: many(collectionReference)
}));

export const tagRelations = relations(tag, ({ many }) => ({
	references: many(referenceTag)
}));

export const apiToken = pgTable(
	'api_token',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		tokenHash: text('token_hash').notNull(),
		prefix: text('prefix').notNull(),
		// Reserved for future multi-user scoping; single-user issues 'full'.
		scope: text('scope').notNull().default('full'),
		// Phase 4 scoping: a token may be pinned to one library and capped at a
		// max role. null + maxRole 'full' = legacy/unrestricted token (works
		// across every library the owner can reach).
		libraryId: uuid('library_id').references(() => library.id, { onDelete: 'cascade' }),
		maxRole: text('max_role', { enum: ['owner', 'editor', 'viewer', 'full'] })
			.notNull()
			.default('full'),
		lastUsedAt: timestamp('last_used_at'),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(table) => [uniqueIndex('api_token_token_hash_idx').on(table.tokenHash)]
);

/**
 * Device-style connect challenges for the browser extension: the popup
 * starts a challenge, the user approves it in a signed-in web tab, and the
 * extension's poll consumes it exactly once (minting the PAT at that point,
 * so no plaintext ever persists here).
 */
export const extensionDevice = pgTable('extension_device', {
	code: text('code').primaryKey(),
	userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
	expiresAt: timestamp('expires_at').notNull(),
	approvedAt: timestamp('approved_at'),
	consumed: boolean('consumed').notNull().default(false)
});

export const attachmentRelations = relations(attachment, ({ one }) => ({
	reference: one(reference, {
		fields: [attachment.referenceId],
		references: [reference.id]
	})
}));
