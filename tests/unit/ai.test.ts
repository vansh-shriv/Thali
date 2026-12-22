import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordSchemas } from '@/core/records';
import { cleanEstimate, spendAi } from '@/server/ai';
import type { Db } from '@/server/db';
import { aiUsage } from '@/server/schema';
import { addUser, testDb } from '../helpers/db';

const guess = {
  name: 'Roti',
  unit: 'roti',
  grams: 40,
  qty: 2,
  kcal: 110,
  protein_g: 3.6,
  carbs_g: 22,
  fat_g: 0.8,
  fibre_g: 3.2,
  added_sugar_g: 0,
  saturated_fat_g: 0.1,
  sodium_mg: 60,
  iron_mg: 1.4,
  calcium_mg: 14,
  vitamin_b12_mcg: 0,
};

describe('estimates from the model', () => {
  it('passes a sensible answer through', () => {
    expect(cleanEstimate({ items: [guess] })).toEqual([
      {
        name: 'Roti',
        unit: 'roti',
        grams: 40,
        qty: 2,
        foodId: null,
        per: {
          kcal: 110,
          protein: 3.6,
          carbs: 22,
          fat: 0.8,
          fibre: 3.2,
          sugar: 0,
          satFat: 0.1,
          sodium: 60,
          iron: 1.4,
          calcium: 14,
          b12: 0,
        },
      },
    ]);
  });

  it('turns any answer into food the database accepts', () => {
    const wild = {
      ...guess,
      name: ' ' + 'n'.repeat(500),
      unit: ' ',
      grams: 1e9,
      qty: -1,
      kcal: 1e9,
      protein_g: NaN,
      carbs_g: Infinity,
      fat_g: 1e9,
      fibre_g: 1e9,
      added_sugar_g: 1e9,
      saturated_fat_g: 1e9,
      sodium_mg: 1e9,
      iron_mg: 1e9,
      calcium_mg: 1e9,
      vitamin_b12_mcg: 1e9,
    };
    const items = cleanEstimate({ items: [wild, { ...guess, name: '  ' }, ...Array(40).fill(guess)] });
    expect(items).toHaveLength(19);
    expect(items[0]).toMatchObject({ unit: 'serving', qty: 1, per: { protein: 0, carbs: 0 } });
    for (const item of items) {
      const entry = { ...item, date: '2026-12-23', meal: 'lunch', loggedAt: 1 };
      expect(recordSchemas.entry.safeParse(entry).error).toBeUndefined();
    }
  });
});

describe('daily allowance', () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(async () => ({ db, close } = await testDb()));
  afterAll(() => close());
  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.stubEnv('ANTHROPIC_API_KEY', 'test');
    await db.delete(aiUsage);
  });
  const outcomes = async (users: string[]) =>
    (await Promise.allSettled(users.map((u) => spendAi(db, u)))).map((r) => r.status === 'fulfilled');

  it('stops one person at their limit, even with requests at the same moment', async () => {
    vi.stubEnv('AI_DAILY_LIMIT', '3');
    const [a, b] = [await addUser(db), await addUser(db)];
    expect((await outcomes(Array(8).fill(a))).filter(Boolean)).toHaveLength(3);
    await expect(spendAi(db, a)).rejects.toMatchObject({ status: 429, message: expect.stringContaining('today’s 3') });
    await expect(spendAi(db, b)).resolves.toBeUndefined();
  });

  it('stops everyone at the total, so extra accounts do not help', async () => {
    vi.stubEnv('AI_DAILY_TOTAL', '4');
    for (let i = 0; i < 4; i++) await spendAi(db, await addUser(db));
    await expect(spendAi(db, await addUser(db))).rejects.toMatchObject({ status: 429, code: 'ai_limit' });
  });

  it('starts again the next day', async () => {
    vi.stubEnv('AI_DAILY_LIMIT', '1');
    const user = await addUser(db);
    await db.insert(aiUsage).values({ userId: user, day: '2026-01-01', used: 1 });
    await expect(spendAi(db, user)).resolves.toBeUndefined();
  });

  it('is off without a key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    await expect(spendAi(db, await addUser(db))).rejects.toMatchObject({ status: 503, code: 'ai_off' });
  });
});
