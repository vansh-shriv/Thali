import { sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { getAuth } from '@/server/auth';
import { getDb } from '@/server/db';
import { SettingError } from '@/server/env';
import { json } from '@/server/http';

/** For uptime checks: 200 when the app is set up and can reach its database */
export async function GET() {
  // Answer each request afresh. Without this, `next build` would try to run it too.
  await connection();
  try {
    await getAuth();
    await (await getDb()).execute(sql`select 1`);
    return json({ ok: true });
  } catch (error) {
    console.error('Health check failed:', error);
    const problem = error instanceof SettingError ? error.message : 'The database cannot be reached.';
    return json({ ok: false, problem }, 503);
  }
}
