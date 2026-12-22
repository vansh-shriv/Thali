import { addDays } from '../core/dates';
import { FOOD, FOODS } from '../core/foods';
import type { Food, FoodRecord, Log, MealKey, WithId } from '../core/types';

export const asFood = (f: WithId<FoodRecord>): Food => ({
  id: f.id,
  name: f.name,
  unit: f.unit,
  grams: f.grams,
  per: f.per,
});

/** Foods whose name or other names contain every typed word, best match first */
export function searchFoods(query: string, own: Food[]): Food[] {
  const q = query.trim().toLowerCase();
  const words = q.split(/\s+/);
  const rank = (f: Food) => {
    const name = f.name.toLowerCase();
    const all = `${name} ${f.words ?? ''}`;
    if (!words.every((w) => all.includes(w))) return 9;
    if (name.startsWith(q)) return 0;
    if (name.split(/[\s,]+/).some((part) => part.startsWith(words[0]))) return 1;
    return all.split(/[\s,]+/).some((part) => part.startsWith(words[0])) ? 2 : 3;
  };
  return [...own, ...FOODS]
    .map((food) => ({ food, rank: rank(food) }))
    .filter((r) => r.rank < 9)
    .sort((a, b) => a.rank - b.rank)
    .map((r) => r.food);
}

/**
 * What this person eats most, counting the last three weeks and leaning towards the meal being logged. Foods that came
 * from an estimate or an import are included too, with the values they were logged with.
 */
export function oftenEaten(log: Log, meal: MealKey, today: string, own: Food[]): Food[] {
  const mine = new Map(own.map((f) => [f.id, f]));
  const score = new Map<string, { food: Food; points: number }>();
  for (let i = 0; i <= 21; i++) {
    for (const e of log[addDays(today, -i)]?.entries ?? []) {
      const known = e.foodId ? (FOOD[e.foodId] ?? mine.get(e.foodId)) : undefined;
      // Logged from a food that has since been deleted: do not bring it back
      if (e.foodId && !known) continue;
      const key = known?.id ?? `${e.name}|${e.unit}`;
      const seen = score.get(key) ?? {
        food: known ?? { id: `log:${key}`, name: e.name, unit: e.unit, grams: e.grams, per: e.per },
        points: 0,
      };
      seen.points += e.meal === meal ? 2 : 1;
      score.set(key, seen);
    }
  }
  return [...score.values()].sort((a, b) => b.points - a.points).map((s) => s.food);
}

/** An id that can be saved with an entry: null for foods that only exist in the log */
export const lastingId = (food: Food) => (food.id.startsWith('log:') ? null : food.id);

const STARTERS = [
  'roti',
  'dal',
  'rice',
  'curd',
  'mixveg',
  'paneer',
  'soyadry',
  'milk',
  'sprouts',
  'roastedchana',
  'sattu',
  'banana',
  'chai',
];
export const starterFoods = () => STARTERS.map((id) => FOOD[id]);
