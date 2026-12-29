/**
 * change_log writer (plan D7: server-authoritative sync).
 *
 * Every CRUD mutation records a row here; `change_log.id` is the monotonic
 * version clients use for delta pulls (GET /api/delta?since=<version>).
 * `payload` carries the new row state (null for deletes).
 */
import { db } from '../db.js';
import { changeLog } from './schema.js';

/** Structural handle to the app db (postgres-js drizzle instance). */
type DrizzleDb = typeof db;

export type ChangeEntityType =
	| 'library'
	| 'reference'
	| 'collection'
	| 'collection_reference'
	| 'tag'
	| 'reference_tag'
	| 'attachment'
	| 'annotation';

export type ChangeOp = 'create' | 'update' | 'delete';

export interface ChangeEntry {
	libraryId: string;
	entityType: ChangeEntityType;
	entityId: string;
	op: ChangeOp;
	payload?: unknown;
}

export async function recordChange(handle: DrizzleDb, entry: ChangeEntry): Promise<number> {
	// JSON round-trip: rows carry Date objects / tsvector strings; jsonb needs
	// plain JSON-serializable data.
	const payload =
		entry.payload == null
			? null
			: (JSON.parse(JSON.stringify(entry.payload)) as Record<string, unknown>);
	const [row] = await handle
		.insert(changeLog)
		.values({
			libraryId: entry.libraryId,
			entityType: entry.entityType,
			entityId: entry.entityId,
			op: entry.op,
			payload
		})
		.returning({ id: changeLog.id });
	if (!row) throw new Error('change_log insert returned no row');
	return row.id;
}
