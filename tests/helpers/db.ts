import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { migrateDatabase, openLocal, type Db } from '@/server/db';
import * as schema from '@/server/schema';

/** In-memory Postgres by default. Set TEST_DATABASE_URL to run the same tests against a real server. */
export async function testDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return { db: await openLocal('memory'), close: async () => {} };
  await migrateDatabase(url);
  const pool = new Pool({ connectionString: url, max: 10 });
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

let n = 0;
export async function addUser(db: Db) {
  const id = `user-${Date.now()}-${n++}`;
  await db.insert(schema.user).values({ id, name: 'Test', email: `${id}@example.com` });
  return id;
}
