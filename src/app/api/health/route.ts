import { sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { getAuth } from '@/server/auth';
import { getDb } from '@/server/db';
import { env, SettingError } from '@/server/env';
import { json } from '@/server/http';

/**
 * For uptime checks: 200 when the app is set up and can reach its database. It also says who can create an account and, on
 * Vercel, which region it runs in, because the app is slow when that is far from the database.
 */
export async function GET() {
  // Answer each request afresh. Without this, `next build` would try to run it too.
  await connection();
  try {
    await getAuth();
    await (await getDb()).execute(sql`select 1`);
    const signUps = env.allowedEmails.length ? 'invited' : 'open';
    return json({ ok: true, signUps, region: process.env.VERCEL_REGION });
  } catch (error) {
    console.error('Health check failed:', error);
    const problem = error instanceof SettingError ? error.message : 'The database cannot be reached.';
    return json({ ok: false, problem }, 503);
  }
}
