import { zeroNutrients } from '@/core/nutrition';
import type { Mutation } from '@/core/sync';
import type { ActivityRecord, DayRecord, EntryRecord, Profile } from '@/core/types';

/** An invented person */
export const profile: Profile = {
  birthMonth: 6,
  birthYear: 1996,
  heightCm: 178,
  sex: 'm',
  goalLow: 70,
  goalHigh: 74,
  activity: 1.35,
  pace: 0.5,
  eggs: true,
  startDate: '2026-12-23',
  startWeight: 88,
  kcal: 1940,
  checkedOn: null,
  swaps: {},
};
export const entry = (over: Partial<EntryRecord> = {}): EntryRecord => ({
  date: '2026-12-23',
  meal: 'lunch',
  name: 'Roti, plain',
  unit: 'roti',
  grams: 40,
  qty: 2,
  per: { ...zeroNutrients(), kcal: 110, protein: 3.6 },
  foodId: 'roti',
  loggedAt: 1,
  ...over,
});
export const walk = (over: Partial<ActivityRecord> = {}): ActivityRecord => ({
  date: '2026-12-23',
  name: 'Brisk walk',
  minutes: 60,
  kcal: 280,
  strength: false,
  routine: null,
  lifts: null,
  loggedAt: 1,
  ...over,
});
let n = 0;
export const put = (entity: Mutation['entity'], key: string, patch: Mutation['patch']): Mutation => ({
  id: `mutation-${n++}`,
  entity,
  key,
  patch,
});
export const day = (over: Partial<DayRecord>) => over;
