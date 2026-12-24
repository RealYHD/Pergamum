/**
 * Delta service (plan D7): server-authoritative sync. change_log.id is the
 * monotonic version; clients pull every change with id > their last version.
 */
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../db.js';
import { changeLog } from '../db/schema.js';

export async function getChanges(libraryId: string, since: number, limit = 500) {
	return db
		.select()
		.from(changeLog)
		.where(and(eq(changeLog.libraryId, libraryId), gt(changeLog.id, since)))
		.orderBy(asc(changeLog.id))
		.limit(limit);
}

export async function currentVersion(libraryId: string): Promise<number> {
	const [{ maxId }] = await db
		.select({ maxId: sql`coalesce(max(id), 0)::int` })
		.from(changeLog)
		.where(eq(changeLog.libraryId, libraryId));
	return Number(maxId ?? 0);
}
