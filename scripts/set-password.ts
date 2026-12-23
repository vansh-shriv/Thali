/**
 * Sets a new password for an account from the server's command line, for when email is not set up:
 *   npm run password -- someone@example.com
 * It prints a new random password and signs the person out everywhere.
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { hashPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../src/server/db';
import { account, session, user } from '../src/server/schema';

async function main(email: string | undefined) {
  if (!email) throw new Error('Usage: npm run password -- someone@example.com');
  if (existsSync('.env')) process.loadEnvFile('.env');
  const db = await getDb();
  const [person] = await db.select().from(user).where(eq(user.email, email));
  if (!person) throw new Error(`There is no account for ${email}.`);

  const password = randomBytes(12).toString('base64url');
  const changed = await db
    .update(account)
    .set({ password: await hashPassword(password), updatedAt: new Date() })
    .where(and(eq(account.userId, person.id), eq(account.providerId, 'credential')))
    .returning({ id: account.id });
  if (!changed.length) throw new Error(`${email} signs in with Google, so there is no password to change.`);
  await db.delete(session).where(eq(session.userId, person.id));
  console.log(`New password for ${email}: ${password}\nSign in with it, then change it in Settings.`);
}

main(process.argv[2]?.trim().toLowerCase()).then(
  () => process.exit(0),
  (error: Error) => {
    console.error(error.message);
    process.exit(1);
  },
);
