import {
  mealLabel,
  type Entry,
  type EntryRecord,
  type Food,
  type MealItem,
  type MealKey,
  type Nutrients,
} from '../core/types';
import { newId } from '../core/format';
import type { Store } from './store';

/** A food with an amount, ready to be added to a day */
export type Serving = { name: string; unit: string; grams: number; per: Nutrients; qty: number; foodId: string | null };

export const serving = (food: Food, qty: number): Serving => ({
  name: food.name,
  unit: food.unit,
  grams: food.grams,
  per: food.per,
  qty,
  foodId: food.id,
});

export function addServings(
  store: Store,
  toast: (message: string, undo?: () => void) => void,
  date: string,
  meal: MealKey,
  servings: (Serving | MealItem)[],
) {
  if (!servings.length) return;
  const now = Date.now();
  const changes = servings.map(({ name, unit, grams, per, qty, foodId }, i) => {
    const record: EntryRecord = { date, meal, name, unit, grams, per, qty, foodId, loggedAt: now + i };
    return { entity: 'entry' as const, key: newId(), patch: record };
  });
  void store.change(changes);
  const what = servings.length === 1 ? servings[0].name : `${servings.length} foods`;
  toast(
    `${what} added to ${mealLabel(meal).toLowerCase()}`,
    () => void store.change(changes.map((c) => ({ ...c, patch: null }))),
  );
}

export function removeEntry(store: Store, toast: (message: string, undo?: () => void) => void, entry: Entry) {
  const { id, ...record } = entry;
  void store.remove('entry', id);
  toast(`${entry.name} removed`, () => void store.put('entry', id, record));
}

/** Copies a list of entries, for "Repeat yesterday" */
export const asServings = (entries: Entry[]): Serving[] =>
  entries.map(({ name, unit, grams, per, qty, foodId }) => ({ name, unit, grams, per, qty, foodId }));
