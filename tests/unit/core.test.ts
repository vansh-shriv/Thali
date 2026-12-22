import { describe, expect, it } from 'vitest';
import { nextStep, mealAt } from '@/core/coach';
import { addDays, daysBetween, isRealDate, weekOf } from '@/core/dates';
import { FOOD, FOODS } from '@/core/foods';
import { portion, times } from '@/core/format';
import { describeItem, IDEAS, ideaItems, nextIdea, picksFor, planDay, TRADES } from '@/core/ideas';
import {
  ageOn,
  budgetFor,
  minHealthyWeight,
  netBurn,
  planKcal,
  profileProblem,
  sum,
  targets,
  zeroNutrients,
} from '@/core/nutrition';
import { currentWeight, forecast, nextMilestone, review, trend, weighIns } from '@/core/progress';
import { emptyDay, MEALS, NUTRIENTS, type Log, type MealKey, type Profile } from '@/core/types';

const today = '2026-12-23';
/** An invented person. The expected values below were worked out by hand from the published formulas. */
const profile: Profile = {
  birthMonth: 6,
  birthYear: 1996,
  heightCm: 178,
  sex: 'm',
  goalLow: 70,
  goalHigh: 74,
  activity: 1.35,
  pace: 0.5,
  eggs: true,
  startDate: today,
  startWeight: 88,
  kcal: 1940,
  checkedOn: null,
  swaps: {},
};
const eat = (log: Log, date: string, kcal: number, meal: MealKey = 'lunch', protein = 0) => {
  const day = (log[date] ??= emptyDay(date));
  day.entries.push({
    id: `${date}-${day.entries.length}-entry`,
    date,
    meal,
    name: 'Food',
    unit: 'plate',
    grams: 0,
    qty: 1,
    per: { ...zeroNutrients(), kcal, protein },
    foodId: null,
    loggedAt: 1,
  });
};
/** Thirty days of a person who really burns `burn` and eats `kcal`, with a noisy scale */
function simulate(burn: number, kcal: number, length = 30) {
  const log: Log = {};
  let weight = 88;
  for (let i = 0; i < length; i++) {
    const date = addDays(today, i);
    eat(log, date, kcal);
    log[date].weight = +(weight + Math.sin(i * 2.1) * 0.5).toFixed(1);
    weight -= (burn - kcal) / 7700;
  }
  return { log, weight, last: addDays(today, length - 1) };
}

describe('food list', () => {
  it('has unique ids and complete, sensible values', () => {
    expect(new Set(FOODS.map((f) => f.id)).size).toBe(FOODS.length);
    for (const f of FOODS) {
      for (const n of NUTRIENTS) expect(f.per[n.key], `${f.id} ${n.key}`).toBeGreaterThanOrEqual(0);
      expect(f.grams, f.id).toBeGreaterThan(0);
      expect(f.per.fibre, f.id).toBeLessThanOrEqual(f.per.carbs);
      expect(f.per.sugar, f.id).toBeLessThanOrEqual(f.per.carbs);
      expect(f.per.satFat, f.id).toBeLessThanOrEqual(f.per.fat);
    }
  });
  it('has calories that agree with the protein, carbs and fat', () => {
    for (const f of FOODS) {
      const energy = f.per.protein * 4 + f.per.carbs * 4 + f.per.fat * 9;
      expect(
        Math.abs(energy - f.per.kcal),
        `${f.id}: ${f.per.kcal} listed, ${energy.toFixed(0)} from macros`,
      ).toBeLessThanOrEqual(Math.max(7, f.per.kcal * 0.09));
    }
  });
});

describe('dates', () => {
  it('moves across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-23', '2027-01-23')).toBe(31);
  });
  it('starts the week on Monday', () =>
    expect(weekOf('2026-12-27')).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]));
  it('rejects dates that do not exist', () =>
    expect([isRealDate('2026-02-30'), isRealDate('2026-2-3'), isRealDate('2028-02-29')]).toEqual([false, false, true]));
});

describe('plan', () => {
  it('counts age by birth month', () =>
    expect([ageOn(profile, '2026-05-31'), ageOn(profile, '2026-06-01')]).toEqual([29, 30]));
  it('sets calories from the formula and pace', () =>
    expect(planKcal(profile, 88, today)).toEqual({ maintenance: 2494, kcal: 1940, atFloor: false }));
  it('never goes below the floor', () => {
    expect(planKcal({ ...profile, sex: 'f', activity: 1.3, pace: 0.7 }, 60, today)).toMatchObject({
      kcal: 1200,
      atFloor: true,
    });
    expect(planKcal({ ...profile, activity: 1.3, pace: 0.7 }, 60, today)).toMatchObject({ kcal: 1500, atFloor: true });
  });
  it('splits the target into macros that add up', () => {
    const t = targets(profile, 1940);
    expect(t).toMatchObject({ protein: 110, fibre: 30, sugar: 24, iron: 19 });
    expect(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - 1940)).toBeLessThan(5);
  });
  it('refuses goals and people it should not plan for', () => {
    expect(profileProblem(profile, 88, today)).toBeNull();
    expect(profileProblem({ ...profile, goalLow: 50 }, 88, today)).toMatch(/underweight/);
    expect(profileProblem({ ...profile, birthYear: 2010 }, 88, today)).toMatch(/doctor/);
    expect(profileProblem({ ...profile, goalLow: 76 }, 88, today)).toMatch(/lower one/);
    expect(profileProblem(profile, 64, today)).toMatch(/already/);
    expect(profileProblem({ ...profile, heightCm: NaN }, 88, today)).toMatch(/Fill in/);
    expect(minHealthyWeight(178)).toBeCloseTo(58.6, 1);
  });
  it('gives back half of what exercise burns', () => {
    const day = emptyDay(today);
    day.activities.push({
      id: 'walk0001',
      date: today,
      name: 'Brisk walk',
      minutes: 60,
      kcal: netBurn(4.3, 88, 60),
      strength: false,
      routine: null,
      lifts: null,
      loggedAt: 1,
    });
    expect(day.activities[0].kcal).toBe(290);
    expect(budgetFor(profile, day)).toBe(2085);
  });
});

describe('meal plan', () => {
  it('describes every planned food without repeating itself', () => {
    const lines = MEALS.flatMap(({ key }) => IDEAS[key].flatMap((_, i) => ideaItems(key, i).map(describeItem)));
    expect(lines).toContain('2 slices brown bread');
    expect(lines).toContain('10 almonds');
    expect(lines).toContain('1 sattu paratha');
    expect(lines.filter((l) => /\b(\w{3,}) \1\b/i.test(l))).toEqual([]);
  });
  it('only uses foods that exist, and trades that save calories', () => {
    for (const { key } of MEALS)
      for (const idea of IDEAS[key]) for (const id of Object.keys(idea.foods)) expect(FOOD[id], id).toBeDefined();
    for (const [a, q, b, r] of TRADES)
      expect(FOOD[a].per.kcal * q - FOOD[b].per.kcal * r, `${a} to ${b}`).toBeGreaterThan(30);
  });
  it.each([0, 1, 2, 3, 4, 5, 6])('lands near the target with enough protein and fibre, day %i', (day) => {
    const { total } = planDay(picksFor(day, true), 1940);
    expect(Math.abs(total.kcal - 1940)).toBeLessThanOrEqual(80);
    expect(total.protein).toBeGreaterThanOrEqual(93);
    expect(total.fibre).toBeGreaterThanOrEqual(30);
  });
  it('leaves eggs out when asked', () => {
    for (let d = 0; d < 7; d++) {
      const { meals } = planDay(picksFor(d, false), 1940);
      expect(
        Object.values(meals)
          .flat()
          .some((i) => i.food.id.startsWith('egg') || i.food.id === 'omelette'),
      ).toBe(false);
    }
    expect(nextIdea('breakfast', 3, false)).toBe(5);
  });
  it('ignores a saved swap that no longer exists', () => expect(picksFor(1, true, { '1lunch': 40 }).lunch).toBe(1));
});

describe('progress', () => {
  it('waits for enough data before changing anything', () => {
    const { log } = simulate(2300, 1940);
    expect(review(log, profile, addDays(today, 5))).toMatchObject({ ready: false });
  });
  it('finds the real burn and steps towards the right target', () => {
    const { log, last } = simulate(2300, 1940);
    const r = review(log, profile, last);
    if (!r.ready) throw new Error('expected a review');
    expect(r.burn).toBeGreaterThan(2200);
    expect(r.burn).toBeLessThan(2400);
    expect(r.next).toBe(1790);
  });
  it('asks for more food when loss is too fast', () => {
    const { log, last } = simulate(3300, 1940);
    expect(review(log, profile, last)).toMatchObject({ ready: true, next: 2090, tooFast: true });
  });
  it('never suggests less than the floor', () => {
    const { log, last } = simulate(1700, 1500);
    expect(review(log, { ...profile, kcal: 1600 }, last)).toMatchObject({ ready: true, next: 1500 });
    expect(review(log, { ...profile, kcal: 1500 }, last)).toMatchObject({ ready: true, next: 1500 });
  });
  it('smooths the scale', () => {
    const { log, weight } = simulate(2300, 1940);
    expect(Math.abs(trend(weighIns(log)).at(-1)!.trend - weight)).toBeLessThan(0.5);
    expect(currentWeight({}, profile)).toBe(88);
  });
  it('forecasts a range and stops at the goal', () => {
    expect(forecast(profile, 88)).toMatchObject({ soonDays: 196, lateDays: 302, measured: false });
    expect(forecast(profile, 73)).toBeNull();
    expect(forecast({ ...profile, pace: 0 }, 88)).toBeNull();
  });
  it('picks milestones in order', () => {
    expect(nextMilestone(profile, 87)).toMatchObject({ first: true });
    expect(nextMilestone(profile, 80)?.kg).toBeCloseTo(78.8, 1);
    expect(nextMilestone(profile, 73.9)).toBeNull();
  });
});

describe('next step', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 23, h, m);
  const step = (log: Log, now: Date, date = today) => nextStep({ log, profile, date, today, now });
  it('knows the meal by the clock', () =>
    expect([8, 11, 13, 17, 20].map((h) => mealAt(at(h)))).toEqual([
      'breakfast',
      'midmorning',
      'lunch',
      'evening',
      'dinner',
    ]));
  it('sends a night owl to bed', () =>
    expect(step({}, at(2)).action).toEqual({ kind: 'go-to-date', label: 'Open yesterday', date: '2026-12-22' }));
  it('asks for a morning weigh-in when it has been a few days', () =>
    expect(step({}, at(8)).action.kind).toBe('weigh'));
  it('suggests a meal that fits, once weighed', () => {
    const log: Log = { [today]: { ...emptyDay(today), weight: 88 } };
    expect(step(log, at(8)).action).toMatchObject({ kind: 'eat-idea', meal: 'breakfast' });
  });
  it('does not punish a day that went over', () => {
    const log: Log = {};
    eat(log, today, 2500);
    expect(step(log, at(20)).title).toBe('You are 560 over today');
    expect(step(log, at(20)).body).toMatch(/Leave it there/);
  });
  it('speaks up when very little was eaten', () => {
    const log: Log = {};
    eat(log, today, 700, 'dinner');
    expect(step(log, at(22)).title).toMatch(/very little/);
  });
  it('points out missing protein, then finishes the day', () => {
    const log: Log = {};
    eat(log, today, 1600, 'dinner', 70);
    expect(step(log, at(20)).title).toBe('40 g of protein to go');
    eat(log, today, 250, 'dinner', 40);
    expect(step(log, at(20)).title).toBe('Done for today');
  });
});

describe('small things', () => {
  it('writes amounts the way people say them', () => {
    const said: [number, string, string][] = [
      [2, 'roti', '2 roti'],
      [0.5, 'katori', '0.5 katori'],
      [1, 'slice', '1 slice'],
      [2, 'slice', '2 slices'],
      [1.5, 'glass', '1.5 glasses'],
      [2, 'sandwich', '2 sandwiches'],
      [3, 'boiled egg', '3 boiled eggs'],
      [2, 'moong dal chilla', '2 moong dal chilla'],
      [1.5, '50 g', '75 g'],
      [1, '250 ml glass', '250 ml glass'],
      [2, '250 ml glass', '500 ml'],
      [2, '100g', '200 g'],
      [0.5, '6 pieces', '3 pieces'],
      [2, 'pcs', '2 pcs'],
      [2, 'कटोरी', '2 कटोरी'],
    ];
    for (const [qty, unit, words] of said) expect(portion(qty, unit)).toBe(words);
  });
  it('keeps the wording that downloaded spreadsheets use', () => {
    expect([times(2, 'roti'), times(1.5, '50 g'), times(2, '250 ml glass')]).toEqual(['2 × roti', '75 g', '500 ml']);
  });
  it('adds portions', () => expect(sum([{ per: FOOD.roti.per, qty: 2 }]).kcal).toBe(220));
});
