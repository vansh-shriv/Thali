import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_FULL, MAX_MUTATIONS, MAX_RECORDS, type Mutation, type Row } from '@/core/sync';
import type { Db } from '@/server/db';
import * as schema from '@/server/schema';
import { sync, syncRequestSchema } from '@/server/sync';
import { addUser, testDb } from '../helpers/db';
import { entry, profile, put, walk } from '../helpers/records';

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await testDb()));
afterAll(() => close());

const send = (user: string, cursor: number, ...mutations: Mutation[]) => sync(db, user, { cursor, mutations });
const find = (rows: Row[], key: string) => rows.find((r) => r.key === key)?.data;

describe('saving and reading back', () => {
  it('returns every kind of record exactly as it was sent', async () => {
    const user = await addUser(db);
    const food = {
      name: 'Mess kheer',
      unit: 'bowl',
      grams: 150,
      per: entry().per,
      barcode: '8901234567890',
      createdAt: 5,
    };
    const meal = {
      name: 'Usual breakfast',
      items: [{ name: 'Roti', unit: 'roti', grams: 40, qty: 2, per: entry().per, foodId: 'roti' }],
      createdAt: 6,
    };
    const lifts = { '0': { kg: '12.5', reps: '12, 11, 10' } };
    const sent = [
      put('profile', 'me', { ...profile, swaps: { '3lunch': 2 } }),
      put('day', '2026-12-23', { weight: 88.1, sleep: 7.25 }),
      put('entry', 'entry-0001', entry({ qty: 1.5 })),
      put('activity', 'activity-1', walk({ lifts, routine: 'A' })),
      put('food', 'food-0001', food),
      put('meal', 'meal-0001', meal),
    ];
    const { rows, rejected, cursor } = await send(user, 0, ...sent);
    expect(rejected).toEqual([]);
    expect(cursor).toBe(6);
    expect(find(rows, 'me')).toEqual({ ...profile, swaps: { '3lunch': 2 } });
    expect(find(rows, '2026-12-23')).toEqual({ weight: 88.1, sleep: 7.25, water: null, steps: null, waist: null });
    expect(find(rows, 'entry-0001')).toEqual(entry({ qty: 1.5 }));
    expect(find(rows, 'activity-1')).toEqual(walk({ lifts, routine: 'A' }));
    expect(find(rows, 'food-0001')).toEqual(food);
    expect(find(rows, 'meal-0001')).toEqual(meal);
  });

  it('only sends what changed since the cursor', async () => {
    const user = await addUser(db);
    const first = await send(user, 0, put('entry', 'entry-0001', entry()), put('entry', 'entry-0002', entry()));
    expect((await send(user, first.cursor)).rows).toEqual([]);
    const second = await send(user, first.cursor, put('entry', 'entry-0002', { qty: 3 }));
    expect(second.rows.map((r) => r.key)).toEqual(['entry-0002']);
    expect(second.rows[0].data).toEqual(entry({ qty: 3 }));
  });

  it('merges different fields from two devices on the same day', async () => {
    const user = await addUser(db);
    await send(user, 0, put('day', '2026-12-23', { water: 4 }));
    await send(user, 0, put('day', '2026-12-23', { steps: 6000 }));
    expect(find((await send(user, 0)).rows, '2026-12-23')).toMatchObject({ water: 4, steps: 6000 });
  });

  it('tells other devices about a deletion, and lets undo bring it back', async () => {
    const user = await addUser(db);
    const { cursor } = await send(user, 0, put('entry', 'entry-0001', entry()));
    const removed = await send(user, cursor, put('entry', 'entry-0001', null));
    expect(removed.rows).toMatchObject([{ key: 'entry-0001', data: null }]);
    const back = await send(user, removed.cursor, put('entry', 'entry-0001', entry()));
    expect(back.rows[0].data).toEqual(entry());
    expect((await send(user, 0, put('entry', 'never-existed', null))).rejected).toEqual([]);
  });

  it('applies several changes to one record in order, and repeats are harmless', async () => {
    const user = await addUser(db);
    const batch = [
      put('entry', 'entry-0001', entry()),
      put('entry', 'entry-0001', { qty: 4 }),
      put('entry', 'entry-0001', { meal: 'dinner' }),
    ];
    await send(user, 0, ...batch);
    const again = await send(user, 0, ...batch);
    expect(find(again.rows, 'entry-0001')).toEqual(entry({ qty: 4, meal: 'dinner' }));
  });
});

describe('keeping people apart', () => {
  it('never shows or changes another person’s rows, even with the same id', async () => {
    const [a, b] = [await addUser(db), await addUser(db)];
    await send(a, 0, put('entry', 'same-id-01', entry({ name: 'Mine' })), put('day', '2026-12-23', { weight: 80 }));
    await send(b, 0, put('entry', 'same-id-01', entry({ name: 'Theirs' })));
    await send(b, 0, put('entry', 'same-id-01', null), put('day', '2026-12-23', null));
    const { rows } = await send(a, 0);
    expect(find(rows, 'same-id-01')).toMatchObject({ name: 'Mine' });
    expect(find(rows, '2026-12-23')).toMatchObject({ weight: 80 });
  });
  it('removes everything with the account', async () => {
    const user = await addUser(db);
    await send(user, 0, put('profile', 'me', profile), put('entry', 'entry-0001', entry()));
    await db.delete(schema.user).where(eq(schema.user.id, user));
    for (const table of [schema.profile, schema.entry, schema.syncState])
      expect(await db.select().from(table).where(eq(table.userId, user))).toEqual([]);
  });
});

describe('refusing bad data', () => {
  it('rejects only the bad change and says what the record still is', async () => {
    const user = await addUser(db);
    const { rows, rejected } = await send(
      user,
      0,
      put('entry', 'entry-0001', entry()),
      put('entry', 'entry-0001', { qty: -1 }),
      put('entry', 'entry-0002', { qty: 1 }),
      put('day', '2026-02-30', { water: 1 }),
      put('entry', 'x', entry()),
      put('day', '2026-12-23', { weight: 900 }),
    );
    expect(rejected.map((r) => r.key).sort()).toEqual(['2026-02-30', '2026-12-23', 'entry-0001', 'entry-0002', 'x']);
    expect(rejected.find((r) => r.key === 'entry-0001')?.current).toEqual(entry());
    expect(find(rows, 'entry-0001')).toEqual(entry());
    expect(rows).toHaveLength(1);
  });
  it('will not store an unsafe plan', async () => {
    const user = await addUser(db);
    const bad = [
      { goalLow: 45 },
      { birthYear: new Date().getFullYear() - 12 },
      { kcal: 1000 },
      { kcal: 1300 },
      { pace: 2 },
    ];
    for (const change of bad)
      expect(
        (await send(user, 0, put('profile', 'me', { ...profile, ...change }))).rejected,
        JSON.stringify(change),
      ).toHaveLength(1);
  });
  it('limits the size of a single record', async () => {
    const user = await addUser(db);
    const many = (n: number) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i), { kg: '5', reps: '8' }]));
    const { rejected } = await send(
      user,
      0,
      put('activity', 'activity-1', walk({ lifts: many(41) })),
      put('activity', 'activity-2', walk({ lifts: many(40) })),
    );
    expect(rejected).toMatchObject([{ key: 'activity-1' }]);
  });

  it('drops fields it does not know', async () => {
    const user = await addUser(db);
    const { rows } = await send(
      user,
      0,
      put('entry', 'entry-0001', { ...entry(), userId: 'someone-else', rev: 999, deleted: true } as never),
    );
    expect(rows[0].data).toEqual(entry());
    expect(rows[0].rev).toBe(1);
  });
  it('checks the shape of the request', () => {
    const ok = { cursor: 0, mutations: [put('entry', 'entry-0001', entry())] };
    expect(syncRequestSchema.safeParse(ok).success).toBe(true);
    for (const bad of [
      { ...ok, cursor: -1 },
      { ...ok, cursor: 1.5 },
      { cursor: 0 },
      { cursor: 0, mutations: [{ id: 'a', entity: 'user', key: 'k', patch: {} }] },
      { cursor: 0, mutations: Array(201).fill(ok.mutations[0]) },
    ])
      expect(syncRequestSchema.safeParse(bad).success).toBe(false);
  });
});

describe('large and concurrent use', () => {
  it('stops one account from filling the database, and leaves everyone else alone', async () => {
    const [hoarder, neighbour] = [await addUser(db), await addUser(db)];
    const meal = { name: 'Lunch', items: [{ ...entry(), qty: 1 }], createdAt: 1 };
    const id = (i: number) => `meal-${String(i).padStart(4, '0')}`;
    const max = MAX_RECORDS.meal;
    for (let i = 0; i < max; i += MAX_MUTATIONS) {
      const batch = Array.from({ length: Math.min(MAX_MUTATIONS, max - i) }, (_, k) => put('meal', id(i + k), meal));
      expect((await send(hoarder, 0, ...batch)).rejected).toEqual([]);
    }

    const { rejected } = await send(hoarder, 0, put('meal', id(max), meal), put('meal', id(0), { name: 'Dinner' }));
    expect(rejected).toMatchObject([{ key: id(max), reason: ACCOUNT_FULL, current: null }]);
    const stored = await db.select().from(schema.meal).where(eq(schema.meal.userId, hoarder));
    expect(stored).toHaveLength(max);
    expect(stored.find((m) => m.id === id(0))?.name).toBe('Dinner');

    // Deleting leaves a marker behind for other devices, so it does not make room, but undo still works
    expect((await send(hoarder, 0, put('meal', id(1), null), put('meal', id(max), meal))).rejected).toHaveLength(1);
    expect((await send(hoarder, 0, put('meal', id(1), meal))).rejected).toEqual([]);
    // Other kinds of record, and other people, are not affected
    expect((await send(hoarder, 0, put('entry', 'entry-0001', entry()))).rejected).toEqual([]);
    expect((await send(neighbour, 0, put('meal', id(0), meal))).rejected).toEqual([]);
  });

  it('pages through a long history without losing or repeating rows', async () => {
    const user = await addUser(db);
    const all = Array.from({ length: 2300 }, (_, i) =>
      put('entry', `entry-${String(i).padStart(5, '0')}`, entry({ loggedAt: i })),
    );
    for (let i = 0; i < all.length; i += 200) await send(user, 1e9, ...all.slice(i, i + 200));
    const seen: string[] = [];
    let cursor = 0;
    let rounds = 0;
    for (let more = true; more; rounds++) {
      const page = await send(user, cursor);
      seen.push(...page.rows.map((r) => r.key));
      ({ cursor, hasMore: more } = page);
    }
    expect(rounds).toBe(3);
    expect(new Set(seen).size).toBe(2300);
    expect(seen).toHaveLength(2300);
  });
  it('gives every change its own place when devices write at the same moment', async () => {
    const user = await addUser(db);
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        send(user, 0, put('entry', `entry-${1000 + i}`, entry()), put('day', '2026-12-23', { steps: i })),
      ),
    );
    const { rows, cursor } = await send(user, 0);
    expect(cursor).toBe(24);
    expect(new Set(rows.map((r) => r.rev)).size).toBe(rows.length);
    expect(rows).toHaveLength(13);
  });
  it('asks a device to start over when the server is older than its cursor', async () => {
    const user = await addUser(db);
    await send(user, 0, put('entry', 'entry-0001', entry()));
    const answer = await send(user, 500);
    expect(answer).toMatchObject({ reset: true, cursor: 1 });
    expect(answer.rows).toHaveLength(1);
  });
});
