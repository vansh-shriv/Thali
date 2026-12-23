import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { getAuth } from '@/server/auth';
import type { Db } from '@/server/db';
import { user } from '@/server/schema';
import { testDb } from '../helpers/db';

const site = 'https://thali.example';
const id = Date.now();
const friend = `friend-${id}@example.com`;

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await testDb());
  // The app keeps its one connection here
  Object.assign(globalThis, { thaliDb: Promise.resolve(db) });
  vi.stubEnv('APP_URL', site);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await close();
});

async function signUp(email: string, name = 'Test') {
  const auth = await getAuth();
  const response = await auth.handler(
    new Request(`${site}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: site },
      body: JSON.stringify({ name, email, password: 'only used in this test' }),
    }),
  );
  return { status: response.status, code: (await response.json()).code };
}
const accounts = (email: string) => db.select({ id: user.id }).from(user).where(eq(user.email, email));

it('lets only the addresses in ALLOWED_EMAILS create an account', async () => {
  vi.stubEnv('ALLOWED_EMAILS', ` ${friend.toUpperCase()} , second-${id}@example.com`);
  for (const email of [`stranger-${id}@example.com`, `${friend}.evil.test`, `x${friend}`]) {
    expect(await signUp(email)).toEqual({ status: 403, code: 'signups_closed' });
    expect(await accounts(email)).toHaveLength(0);
  }
  expect((await signUp(friend)).status).toBe(200);
  expect((await signUp(`SECOND-${id}@example.com`)).status).toBe(200);
  expect(await accounts(friend)).toHaveLength(1);
});

it('lets anyone create an account when the list is empty', async () => {
  vi.stubEnv('ALLOWED_EMAILS', '');
  expect((await signUp(`anyone-${id}@example.com`)).status).toBe(200);
});

it('does not let anyone store a book in their name', async () => {
  vi.stubEnv('ALLOWED_EMAILS', '');
  const email = `author-${id}@example.com`;
  expect(await signUp(email, 'x'.repeat(321))).toEqual({ status: 403, code: 'details_too_long' });
  expect(await accounts(email)).toHaveLength(0);

  const auth = await getAuth();
  const update = new Request(`${site}/api/auth/update-user`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: site },
    body: JSON.stringify({ name: 'x' }),
  });
  expect((await auth.handler(update)).status).toBe(404);
});
