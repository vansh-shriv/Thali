import { addDays, daysBetween, weekday } from './dates';
import { bestIdea, IDEAS, ideaItems } from './ideas';
import { budgetFor, eatenOn, sum, targets } from './nutrition';
import { weighIns } from './progress';
import { MEALS, mealLabel, type Log, type MealKey, type Profile } from './types';

export type StepAction =
  | { kind: 'add-food'; label: string; meal?: MealKey }
  | { kind: 'open-plan'; label: string }
  | { kind: 'weigh'; label: string }
  | { kind: 'water'; label: string }
  | { kind: 'go-to-date'; label: string; date: string }
  | { kind: 'eat-idea'; label: string; meal: MealKey; idea: number }
  | { kind: 'next-idea'; label: string; meal: MealKey; idea: number };

export type Step = { title: string; body: string; action: StepAction; secondary?: StepAction };

const ORDER = MEALS.map((m) => m.key);
/** Share of the day's calories that each meal usually takes */
const SHARE: Record<MealKey, number> = { breakfast: 0.23, midmorning: 0.1, lunch: 0.31, evening: 0.11, dinner: 0.27 };

/** The meal a person is most likely logging at this time */
export function mealAt(now: Date): MealKey {
  const h = now.getHours() + now.getMinutes() / 60;
  if (h < 10.5) return 'breakfast';
  if (h < 12.25) return 'midmorning';
  if (h < 16) return 'lunch';
  if (h < 19) return 'evening';
  return 'dinner';
}

/** One clear next step, chosen from the time of day and what is already logged */
export function nextStep(input: {
  log: Log;
  profile: Profile;
  date: string;
  today: string;
  now: Date;
  ideas?: Partial<Record<MealKey, number>>;
}): Step {
  const { log, profile, date, today, now, ideas = {} } = input;
  const day = log[date];
  const eaten = eatenOn(day);
  const goal = targets(profile, profile.kcal);
  const budget = budgetFor(profile, day);
  const left = budget - eaten.kcal;
  const proteinLeft = goal.protein - eaten.protein;
  const hour = now.getHours();
  const n = (x: number) => Math.round(x).toLocaleString('en-IN');

  if (date !== today) {
    if (!eaten.kcal)
      return {
        title: 'Nothing logged for this day',
        body: 'Add what you remember. A rough entry beats a blank one.',
        action: { kind: 'add-food', label: 'Add food' },
      };
    return {
      title: `${n(eaten.kcal)} kcal eaten, ${n(eaten.protein)} g protein`,
      body:
        left < -100
          ? 'This day went over. One day does not decide a week, so nothing needs making up.'
          : 'You can still add anything you missed.',
      action: { kind: 'add-food', label: 'Add food' },
    };
  }
  if (hour < 4)
    return {
      title: 'Sleep first, eat later',
      body: 'Short sleep makes you hungrier the next day. If you ate late, log it under yesterday so this day starts fresh.',
      action: { kind: 'go-to-date', label: 'Open yesterday', date: addDays(today, -1) },
    };
  if (left < -100)
    return {
      title: `You are ${n(-left)} over today`,
      body: 'Leave it there. Eat your normal plan tomorrow. Skipping meals to make up for it tends to backfire.',
      action: { kind: 'open-plan', label: 'See the plan' },
    };

  const weights = weighIns(log);
  if (hour < 11 && (!weights.length || daysBetween(weights.at(-1)!.date, today) >= 3))
    return {
      title: 'Weigh in before breakfast',
      body: 'After the toilet, before food or water. Two or three mornings a week is plenty.',
      action: { kind: 'weigh', label: 'Add weight' },
    };

  const has = (m: MealKey) => (day?.entries ?? []).some((e) => e.meal === m);
  if (hour >= 21 && eaten.kcal > 0 && eaten.kcal < budget * 0.6 && has('dinner'))
    return {
      title: 'You have eaten very little today',
      body: `There are ${n(left)} kcal left. Eating far below the plan costs muscle and makes tomorrow harder, so have a proper snack or meal.`,
      action: { kind: 'add-food', label: 'Add food' },
    };

  let meal = mealAt(now);
  while (has(meal) && meal !== 'dinner') meal = ORDER[ORDER.indexOf(meal) + 1];
  if (has(meal)) {
    if (left > 150 && proteinLeft > 15)
      return {
        title: `${n(proteinLeft)} g of protein to go`,
        body: 'A glass of milk, a bowl of curd or a handful of roasted chana would close most of it.',
        action: { kind: 'add-food', label: 'Add food', meal: 'dinner' },
      };
    return {
      title: 'Done for today',
      body: 'Everything is logged. Finish your water and get seven to eight hours of sleep.',
      action: { kind: 'water', label: 'Log a glass of water' },
    };
  }

  const ahead = ORDER.slice(ORDER.indexOf(meal)).filter((m) => !has(m));
  const weight = SHARE[meal] / ahead.reduce((t, m) => t + SHARE[m], 0);
  const kcal = Math.max(100, Math.min(750, left * weight));
  const idea = ideas[meal] ?? bestIdea(meal, kcal, Math.max(0, proteinLeft) * weight, weekday(date), profile.eggs);
  const totals = sum(ideaItems(meal, idea));
  return {
    title: `${mealLabel(meal)}: ${IDEAS[meal][idea].title}`,
    body: `About ${n(totals.kcal)} kcal and ${n(totals.protein)} g protein, chosen to fit what you have left. ${IDEAS[meal][idea].tip}`,
    action: { kind: 'eat-idea', label: 'I ate this', meal, idea },
    secondary: { kind: 'next-idea', label: 'Something else', meal, idea },
  };
}
