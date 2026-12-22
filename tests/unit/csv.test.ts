import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCsv, readCsv, toCsv } from '@/core/csv';
import { buildLog } from '@/core/log';
import { eatenOn } from '@/core/nutrition';
import { backupSchema, recordSchemas } from '@/core/records';
import { entry, profile, walk } from '../helpers/records';

const day = { water: 6, steps: 8200, sleep: 7.5, weight: 88.2, waist: 98 };
const log = buildLog(
  [{ date: '2026-12-23', ...day }],
  [
    { id: 'entry-0001', ...entry({ qty: 1.5 }) },
    {
      id: 'entry-0002',
      ...entry({ name: '=HYPERLINK("http://x"),\nPaneer', unit: '50 g', meal: 'dinner', loggedAt: 2 }),
    },
    { id: 'entry-0003', ...entry({ loggedAt: 3 }) },
    { id: 'entry-0004', ...entry({ loggedAt: 4 }) },
  ],
  [
    { id: 'walk-0001', ...walk() },
    { id: 'work-0001', ...walk({ name: 'Full-body workout B', strength: true, routine: 'B', loggedAt: 2 }) },
  ],
);

describe('spreadsheet export', () => {
  const csv = toCsv(log);
  it('comes back the same when imported', () => {
    const back = readCsv(csv);
    expect(back.skipped).toBe(0);
    expect(back.days).toEqual([{ date: '2026-12-23', record: day }]);
    expect(back.entries).toHaveLength(4);
    expect(back.entries[0]).toMatchObject({ meal: 'lunch', name: 'Roti, plain', unit: 'roti', qty: 1.5 });
    expect(back.activities).toMatchObject([
      { name: 'Brisk walk', minutes: 60, kcal: 280, strength: false },
      { routine: 'B', strength: true },
    ]);
    const again = buildLog([{ date: '2026-12-23', ...day }], back.entries, back.activities);
    expect(eatenOn(again['2026-12-23']).kcal).toBeCloseTo(eatenOn(log['2026-12-23']).kcal, 1);
  });
  it('gives the same ids every time, and different ids to identical rows', () => {
    const [a, b] = [readCsv(csv), readCsv(csv)];
    expect(a.entries.map((e) => e.id)).toEqual(b.entries.map((e) => e.id));
    expect(new Set([...a.entries, ...a.activities].map((e) => e.id)).size).toBe(6);
  });
  it('defuses formulas for spreadsheets but keeps the name on import', () => {
    expect(
      parseCsv(csv)
        .flat()
        .filter((v) => /^[=+\-@]/.test(v)),
    ).toEqual([]);
    expect(readCsv(csv).entries.find((e) => e.meal === 'dinner')?.name).toBe('=HYPERLINK("http://x"),\nPaneer');
  });
  it('only produces records the server accepts', () => {
    const { entries, activities, days } = readCsv(csv);
    for (const { id, ...e } of entries) expect(recordSchemas.entry.safeParse(e).success, id).toBe(true);
    for (const { id, ...a } of activities) expect(recordSchemas.activity.safeParse(a).success, id).toBe(true);
    for (const d of days) expect(recordSchemas.day.safeParse(d.record).success).toBe(true);
  });
});

describe('a file from the first version of Thali', () => {
  const { days, entries, activities, skipped } = readCsv(readFileSync('tests/fixtures/thali-artifact.csv', 'utf8'));
  it('imports meals, workouts and weigh-ins', () => {
    expect(skipped).toBe(0);
    expect(days[0].record).toMatchObject({ weight: 88.2, waist: 98, water: 4 });
    expect(entries.map((e) => e.name)).toContain('Soya chunk curry');
    expect(entries.find((e) => e.name === 'Roti, plain')).toMatchObject({
      qty: 2,
      unit: 'roti',
      per: { kcal: 110, protein: 3.6 },
    });
    expect(activities).toMatchObject([{ name: 'Full-body workout A', routine: 'A', strength: true, minutes: 40 }]);
    for (const { id, ...e } of entries) expect(recordSchemas.entry.safeParse(e).success, id).toBe(true);
  });
});

it('refuses files that are something else', () => {
  expect(() => readCsv('a,b\n1,2')).toThrow(/does not look like/);
  expect(() => readCsv('')).toThrow();
  expect(
    readCsv('Date,Type,Meal,Name,Amount,Calories\n2026-99-99,Food,Lunch,Roti,1,10\n2026-12-01,Food,Supper,Roti,1,10')
      .skipped,
  ).toBe(2);
});

it('checks a backup before restoring it', () => {
  const backup = {
    app: 'thali',
    version: 1,
    exportedAt: 'now',
    profile,
    days: { '2026-12-23': day },
    entries: { 'entry-0001': entry() },
    activities: {},
    foods: {},
    meals: {},
  };
  expect(backupSchema.safeParse(backup).success).toBe(true);
  expect(backupSchema.safeParse({ ...backup, entries: { 'entry-0001': entry({ qty: -2 }) } }).success).toBe(false);
  expect(backupSchema.safeParse({ ...backup, app: 'other' }).success).toBe(false);
});
