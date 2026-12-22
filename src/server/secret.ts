import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Db } from './db';
import { serverSecret } from './schema';

/**
 * The key that signs sessions when BETTER_AUTH_SECRET is not set. It is made on the first start and kept in the
 * database. If several servers start at once, the first one to save its key wins and the others use that.
 */
export async function ownSecret(db: Db): Promise<string> {
  const name = 'sessions';
  await db
    .insert(serverSecret)
    .values({ name, value: randomBytes(32).toString('base64url') })
    .onConflictDoNothing();
  const [row] = await db.select().from(serverSecret).where(eq(serverSecret.name, name));
  return row.value;
}
