import { FOOD } from './foods';
import { portion } from './format';
import { sum } from './nutrition';
import { MEALS, type Food, type MealKey, type Nutrients } from './types';

export type Idea = { title: string; foods: Record<string, number>; tip: string };

/** Meal ideas for a vegetarian day. Amounts are food id -> number of units. Add new ones at the end: saved swaps use the position. */
// prettier-ignore
export const IDEAS: Record<MealKey, Idea[]> = {
  breakfast: [
    { title: 'Moong chilla and curd', foods: { moongchilla: 2, curd: 1, guava: 1 }, tip: 'Cook on a non-stick pan with one teaspoon of oil at most.' },
    { title: 'Oats with milk, yogurt and banana', foods: { oats: 1, milklow: 1, greekyogurt: 1, banana: 1 }, tip: 'Skip sugar. The banana sweetens it enough.' },
    { title: 'Paneer toast', foods: { brownbread: 2, lowpaneer: 1.5, salad: 1, apple: 1, chainosugar: 1 }, tip: 'Crumble the paneer with chilli, salt and coriander.' },
    { title: 'Poha with sprouts', foods: { poha: 1, sprouts: 1, curd: 1 }, tip: 'Sprouts fix the one weak spot of poha, which is protein.' },
    { title: 'Eggs on toast', foods: { egg: 2, brownbread: 2, milklow: 1, orange: 1 }, tip: 'One or two egg mornings a week also helps with B12.' },
    { title: 'Idli, sambar and curd', foods: { idli: 3, sambar: 1.5, curd: 1 }, tip: 'Extra sambar beats extra coconut chutney.' },
    { title: 'Sattu paratha and curd', foods: { sattuparatha: 1, curd: 1, guava: 1 }, tip: 'Roast it with a teaspoon of ghee, not a tablespoon.' },
  ],
  midmorning: [
    { title: 'Guava and roasted chana', foods: { guava: 1, roastedchana: 1 }, tip: 'Easy to carry to your desk.' },
    { title: 'Buttermilk and almonds', foods: { buttermilk: 1, almonds: 1 }, tip: 'Count the almonds. It is easy to eat thirty.' },
    { title: 'Apple and Greek yogurt', foods: { apple: 1, greekyogurt: 1 }, tip: 'Plain yogurt, not a flavoured cup.' },
    { title: 'Orange and roasted chana', foods: { orange: 1, roastedchana: 1 }, tip: 'Vitamin C helps you absorb the iron in chana.' },
  ],
  lunch: [
    { title: 'Roti, rajma, sabzi and curd', foods: { roti: 2, rajma: 1.5, mixveg: 1, curd: 1, salad: 1 }, tip: 'Eat the salad first.' },
    { title: 'Roti, dal and soya chunks', foods: { roti: 2, dal: 1, soyadry: 1, lauki: 1, salad: 1 }, tip: 'Boil the soya, squeeze it dry, then toss with spices.' },
    { title: 'Mess plate, done right', foods: { roti: 2, messdal: 2, mixveg: 1, curd: 1, salad: 1 }, tip: 'Two katoris of dal, and leave the oil floating on the sabzi.' },
    { title: 'Rice, sambar, sprouts and curd', foods: { rice: 1, sambar: 1.5, cabbage: 1, curd: 1, sprouts: 1 }, tip: 'One katori of rice, levelled, not heaped.' },
    { title: 'Roti, chole and raita', foods: { roti: 2, chole: 1.5, raita: 1, salad: 1 }, tip: 'Roti instead of bhature saves several hundred calories.' },
    { title: 'Rice, kala chana and saag', foods: { rice: 1, kalachana: 1.5, saag: 1, curd: 1, salad: 1 }, tip: 'Squeeze lemon on the saag for better iron absorption.' },
  ],
  evening: [
    { title: 'Milk and roasted chana', foods: { milklow: 1, roastedchana: 1 }, tip: 'Double toned milk keeps the protein and drops the fat.' },
    { title: 'Chai and makhana', foods: { chainosugar: 1, makhana: 1 }, tip: 'Same tea break, without the namkeen or biscuits.' },
    { title: 'Sprouts chaat and milk', foods: { sprouts: 1, milklow: 1 }, tip: 'Onion, tomato, lemon and chaat masala.' },
    { title: 'Whey and banana', foods: { whey: 1, banana: 1 }, tip: 'Optional. Handy after a workout when protein is short.' },
    { title: 'Greek yogurt and guava', foods: { greekyogurt: 1, guava: 1 }, tip: 'High in protein and fibre for under 200 calories.' },
    { title: 'Sattu drink and an orange', foods: { sattu: 1, orange: 1 }, tip: 'Lemon, roasted cumin and black salt. No sugar needed.' },
  ],
  dinner: [
    { title: 'Paneer bhurji and roti', foods: { paneerbhurji: 1, roti: 2, salad: 1 }, tip: 'Cook it in one teaspoon of oil. Paneer already has fat.' },
    { title: 'Soya curry and roti', foods: { soyacurry: 1, roti: 2, mixveg: 1, salad: 1 }, tip: 'The best protein for the price on this list.' },
    { title: 'Khichdi, yogurt and sprouts', foods: { khichdi: 1, greekyogurt: 1, sprouts: 1, salad: 1 }, tip: 'A light dinner that still has over 20 g of protein.' },
    { title: 'Tofu stir-fry and rice', foods: { tofu: 1.5, stirveg: 1, rice: 1, curd: 1 }, tip: 'High heat, little oil, light on the soy sauce.' },
    { title: 'Palak with low-fat paneer and roti', foods: { saag: 1, lowpaneer: 2, roti: 2, salad: 1 }, tip: 'Add the paneer raw at the end, no frying.' },
    { title: 'Dal, low-fat paneer and roti', foods: { dal: 1, lowpaneer: 1, roti: 2, saag: 1, salad: 1 }, tip: 'Eat it at least two hours before bed if you can.' },
  ],
};

/** Which idea each meal uses by default, Sunday to Saturday */
const WEEK: Record<MealKey, number[]> = {
  breakfast: [4, 0, 1, 2, 3, 1, 5],
  midmorning: [2, 0, 3, 2, 0, 2, 3],
  lunch: [4, 1, 0, 2, 1, 3, 5],
  evening: [0, 4, 2, 0, 2, 0, 4],
  dinner: [1, 0, 5, 1, 3, 1, 4],
};

const EGG_FOODS = new Set(['egg', 'eggwhite', 'omelette', 'eggbhurji']);
export const allowed = (meal: MealKey, index: number, eggs: boolean) =>
  eggs || !Object.keys(IDEAS[meal][index].foods).some((id) => EGG_FOODS.has(id));

/** The next idea for a meal that fits the person's diet */
export function nextIdea(meal: MealKey, index: number, eggs: boolean) {
  const n = IDEAS[meal].length;
  for (let i = 1; i <= n; i++) if (allowed(meal, (index + i) % n, eggs)) return (index + i) % n;
  return index;
}

export type PlannedItem = { food: Food; per: Nutrients; qty: number };

/** "2 roti", "1 katori mixed veg sabzi", "10 almonds": says the unit and the food without repeating either */
export function describeItem({ food, qty }: PlannedItem) {
  const name = food.name.startsWith('Greek') ? food.name : food.name.toLowerCase();
  if (food.unit.includes(name)) return portion(qty, food.unit);
  return name.includes(food.unit) ? portion(qty, name.split(',')[0]) : `${portion(qty, food.unit)} ${name}`;
}

export const ideaItems = (meal: MealKey, index: number): PlannedItem[] =>
  Object.entries(IDEAS[meal][index].foods).map(([id, qty]) => ({ food: FOOD[id], per: FOOD[id].per, qty }));

export function picksFor(day: number, eggs: boolean, swaps: Record<string, number> = {}): Record<MealKey, number> {
  return Object.fromEntries(
    MEALS.map(({ key }) => {
      const saved = swaps[`${day}${key}`];
      const index = saved !== undefined && saved < IDEAS[key].length ? saved : WEEK[key][day];
      return [key, allowed(key, index, eggs) ? index : nextIdea(key, index, eggs)];
    }),
  ) as Record<MealKey, number>;
}

/**
 * A day of meals adjusted to a calorie target. Roti and rice change first, because they are the easiest thing to change
 * on a plate. If the day is still well over, the two snacks are halved.
 */
export function planDay(picks: Record<MealKey, number>, kcal: number) {
  const meals = Object.fromEntries(MEALS.map(({ key }) => [key, ideaItems(key, picks[key])])) as Record<
    MealKey,
    PlannedItem[]
  >;
  const total = () => sum(Object.values(meals).flat());
  const flexible = [...meals.lunch, ...meals.dinner].filter((i) => i.food.id === 'roti' || i.food.id === 'rice');

  for (let n = 0; n < 24; n++) {
    const gap = kcal - total().kcal;
    if (Math.abs(gap) <= 60) break;
    const item = flexible
      .filter((i) => (gap > 0 ? i.qty < 4 : i.qty > 1))
      .sort((a, b) => (gap > 0 ? a.qty - b.qty : b.qty - a.qty))[0];
    if (!item) break;
    const step = Math.abs(gap) / item.per.kcal > 0.8 ? 1 : 0.5;
    if (Math.abs(gap) < (item.per.kcal * step) / 2) break;
    item.qty = Math.max(1, Math.min(4, item.qty + (gap > 0 ? step : -step)));
  }
  if (total().kcal - kcal > 100) for (const item of [...meals.midmorning, ...meals.evening]) item.qty /= 2;
  return { meals, total: total() };
}

/** The idea that best fits the calories and protein available for a meal. The day's planned idea gets a small head start. */
export function bestIdea(meal: MealKey, kcal: number, protein: number, day: number, eggs: boolean) {
  let best = 0;
  let bestScore = Infinity;
  IDEAS[meal].forEach((_, i) => {
    if (!allowed(meal, i, eggs)) return;
    const s = sum(ideaItems(meal, i));
    const score =
      Math.abs(s.kcal - kcal) / kcal +
      Math.max(0, protein - s.protein) / Math.max(protein, 5) -
      (WEEK[meal][day] === i ? 0.15 : 0);
    if (score < bestScore) [best, bestScore] = [i, score];
  });
  return best;
}

/** Swaps worth making: this many of one food for this many of another */
export const TRADES: [string, number, string, number][] = [
  ['samosa', 1, 'roastedchana', 1],
  ['naan', 2, 'roti', 2],
  ['maggi', 1, 'moongchilla', 2],
  ['pbm', 1, 'soyacurry', 1],
  ['cola', 1, 'buttermilk', 1],
  ['namkeen', 1, 'makhana', 1],
  ['alooparatha', 2, 'poha', 1],
  ['chai', 3, 'chainosugar', 3],
];
