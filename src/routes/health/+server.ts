import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.js';

export const GET: RequestHandler = async () => {
	try {
		await db.execute(sql`select 1`);
		return json({ status: 'ok', db: 'up' });
	} catch (err) {
		return json({ status: 'degraded', db: 'down', error: String(err) }, { status: 503 });
	}
};
