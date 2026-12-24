import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './db/schema.js';

const connectionString =
	process.env.DATABASE_URL ?? 'postgres://pergamum:pergamum@localhost:5433/pergamum';

const client = postgres(connectionString, { prepare: false });

export const db = drizzle(client, { schema });
