/**
 * change_log writer (plan D7: server-authoritative sync).
 *
 * Every CRUD mutation records a row here; `change_log.id` is the monotonic
 * version clients use for delta pulls (GET /api/delta?since=<version>).
 * `payload` carries the new row state (null for deletes).
 */
import type { NodePgDatabase } from 'drizzle-orm/postgres-js';
import { changeLog } from './schema.js';

export type ChangeEntityType =
	| 'library'
	| 'reference'
	| 'collection'
	| 'collection_reference'
	| 'tag'
	| 'reference_tag'
	| 'attachment';

export type ChangeOp = 'create' | 'update' | 'delete';

export interface ChangeEntry {
	libraryId: string;
	entityType: ChangeEntityType;
	entityId: string;
	op: ChangeOp;
	payload?: unknown;
}

export async function recordChange(db: NodePgDatabase, entry: ChangeEntry): Promise<number> {
	const [row] = await db
		.insert(changeLog)
		.values({
			libraryId: entry.libraryId,
			entityType: entry.entityType,
			entityId: entry.entityId,
			op: entry.op,
			payload: (entry.payload ?? null) as Record<string, unknown> | null
		})
		.returning({ id: changeLog.id });
	if (!row) throw new Error('change_log insert returned no row');
	return row.id;
}