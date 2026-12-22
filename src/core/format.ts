import { MEALS, type MealKey } from './types';

/** 2150 -> "2,150". At most `digits` decimals, no trailing zeros. */
export const num = (n: number | null | undefined, digits = 0) =>
  (n || 0).toLocaleString('en-IN', { maximumFractionDigits: digits });
export const kg = (n: number) => n.toFixed(1);

const WEIGHT = /^(\d+(?:\.\d+)?) ?(g|ml)\b(.*)$/;
const weigh = (qty: number, [, size, unit, rest]: RegExpExecArray) =>
  `${num(Number(size) * qty)} ${unit}${qty === 1 ? rest : ''}`;

/** "2 × roti", or "75 g" when the unit is already a weight. Downloaded spreadsheets use this, so it must not change. */
export function times(qty: number, unit: string) {
  const weight = WEIGHT.exec(unit);
  return weight ? weigh(qty, weight) : `${num(qty, 2)} × ${unit}`;
}

/** "2 roti", "3 slices" or "75 g", the way people say it */
export function portion(qty: number, unit: string) {
  const weight = WEIGHT.exec(unit);
  if (weight) return weigh(qty, weight);
  // Units that are already a count, such as "6 pieces"
  const count = /^(\d+) (.+)$/.exec(unit);
  if (count) return `${num(Number(count[1]) * qty, 2)} ${count[2]}`;
  return `${num(qty, 2)} ${qty > 1 ? plural(unit) : unit}`;
}

// Said the same for one or many
const UNCHANGED = new Set(
  (
    'roti paratha thepla naan puri katori idli dosa uttapam chilla litti papad ladoo vada amla chikoo curry sabzi ' +
    'tbsp tsp g gm kg ml l pc medium small large'
  ).split(' '),
);
function plural(words: string) {
  const last = words.split(' ').at(-1)!.toLowerCase();
  if (UNCHANGED.has(last) || !/[a-z]$/.test(last) || /[^s]s$/.test(last)) return words;
  return words + (/(s|x|ch|sh|o)$/.test(last) ? 'es' : 's');
}

export const isMeal = (value: unknown): value is MealKey => MEALS.some((m) => m.key === value);

/** Id for a new record. Falls back for older browsers and plain http on a local network. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('');
}
