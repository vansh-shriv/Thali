import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Db } from '@/server/db';
import { env, SettingError } from '@/server/env';
import { serverSecret } from '@/server/schema';
import { ownSecret } from '@/server/secret';
import { testDb } from '../helpers/db';

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await testDb()));
afterAll(() => close());
afterEach(() => vi.unstubAllEnvs());

it('makes one key and gives the same one to every server, even when they start together', async () => {
  await db.delete(serverSecret);
  const keys = await Promise.all(Array.from({ length: 6 }, () => ownSecret(db)));
  expect(new Set(keys).size).toBe(1);
  expect(keys[0]).toMatch(/^[\w-]{43}$/);
  expect(await ownSecret(db)).toBe(keys[0]);
  expect(await db.select().from(serverSecret)).toHaveLength(1);
});

it('uses BETTER_AUTH_SECRET instead when it is set, and refuses a short one', () => {
  vi.stubEnv('BETTER_AUTH_SECRET', '');
  expect(env.authSecret).toBeUndefined();
  vi.stubEnv('BETTER_AUTH_SECRET', 'x'.repeat(32));
  expect(env.authSecret).toBe('x'.repeat(32));
  vi.stubEnv('BETTER_AUTH_SECRET', 'short');
  expect(() => env.authSecret).toThrow(SettingError);
});
