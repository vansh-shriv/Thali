import { toDate } from './dates';
import { NUTRIENTS, type DayLog, type Nutrients, type Portion, type Profile } from './types';

/** Energy in a kilogram of body weight, the usual planning figure */
export const KCAL_PER_KG = 7700;
/** Share of logged exercise that is added back to the food budget. Burn estimates often read high. */
export const BURN_SHARE = 0.5;

export const ACTIVITY_LEVELS = [
  { value: 1.3, label: 'Desk work, little walking' },
  { value: 1.35, label: 'Desk work and a 20 to 30 minute daily walk' },
  { value: 1.5, label: 'On my feet much of the day' },
  { value: 1.65, label: 'Physical job' },
] as const;

export const PACES = [
  { value: 0.3, label: 'Gentle, about 0.3 kg a week' },
  { value: 0.5, label: 'Steady, about 0.5 kg a week' },
  { value: 0.7, label: 'Faster, about 0.7 kg a week' },
  { value: 0, label: 'Maintain my weight' },
] as const;

export const zeroNutrients = (): Nutrients => Object.fromEntries(NUTRIENTS.map((n) => [n.key, 0])) as Nutrients;

export function sum(portions: Portion[]): Nutrients {
  const total = zeroNutrients();
  for (const p of portions) for (const { key } of NUTRIENTS) total[key] += (p.per[key] || 0) * p.qty;
  return total;
}

export const eatenOn = (day: DayLog | undefined): Nutrients => sum(day?.entries ?? []);
export const burntOn = (day: DayLog | undefined): number => (day?.activities ?? []).reduce((t, a) => t + a.kcal, 0);
/** Calories to eat on a day: the plan plus part of what exercise burnt */
export const budgetFor = (profile: Profile, day: DayLog | undefined) =>
  profile.kcal + Math.round(burntOn(day) * BURN_SHARE);

/** Calories an activity burns beyond sitting still. MET is energy cost relative to rest. */
export const netBurn = (met: number, kg: number, minutes: number) => Math.round(((met - 1) * kg * minutes) / 60);

export function ageOn(p: Pick<Profile, 'birthYear' | 'birthMonth'>, today: string) {
  const t = toDate(today);
  return t.getFullYear() - p.birthYear - (t.getMonth() + 1 < p.birthMonth ? 1 : 0);
}

export const bmi = (kg: number, cm: number) => kg / (cm / 100) ** 2;

/** Lowest weight for a height that is not underweight */
export const minHealthyWeight = (cm: number) => 18.5 * (cm / 100) ** 2;

/** Resting energy, Mifflin-St Jeor */
export function restingKcal(
  p: Pick<Profile, 'heightCm' | 'sex' | 'birthYear' | 'birthMonth'>,
  kg: number,
  today: string,
) {
  return 10 * kg + 6.25 * p.heightCm - 5 * ageOn(p, today) + (p.sex === 'm' ? 5 : -161);
}

/** The app never sets a target below this */
export const kcalFloor = (sex: Profile['sex']) => (sex === 'm' ? 1500 : 1200);

type PlanInput = Pick<Profile, 'heightCm' | 'sex' | 'birthYear' | 'birthMonth' | 'activity' | 'pace'>;

export function planKcal(p: PlanInput, kg: number, today: string) {
  const maintenance = restingKcal(p, kg, today) * p.activity;
  const wanted = maintenance - (p.pace * KCAL_PER_KG) / 7;
  const floor = kcalFloor(p.sex);
  return {
    maintenance: Math.round(maintenance),
    kcal: Math.max(floor, Math.round(wanted / 10) * 10),
    atFloor: wanted < floor,
  };
}

/** Daily targets. Protein is 1.5 g per kg of goal weight; micronutrients follow ICMR-NIN 2020 allowances for adults. */
export function targets(p: Pick<Profile, 'goalLow' | 'goalHigh' | 'sex'>, kcal: number): Nutrients {
  const goal = (p.goalLow + p.goalHigh) / 2;
  const protein = Math.round((goal * 1.5) / 5) * 5;
  const fat = Math.round((kcal * 0.27) / 9);
  return {
    kcal,
    protein,
    fat,
    carbs: Math.round((kcal - protein * 4 - fat * 9) / 4),
    fibre: Math.max(p.sex === 'm' ? 30 : 25, Math.round(kcal * 0.015)),
    sugar: Math.round((kcal * 0.05) / 4),
    satFat: Math.round((kcal * 0.1) / 9),
    sodium: 2000,
    iron: p.sex === 'm' ? 19 : 29,
    calcium: 1000,
    b12: 2.2,
  };
}

type ProfileInput = Pick<Profile, 'birthMonth' | 'birthYear' | 'heightCm' | 'goalLow' | 'goalHigh' | 'pace'>;

/**
 * Why a plan should not be made, in words for the person, or null if it is fine.
 * The server runs the same check, so an unsafe goal cannot be saved by any client.
 */
export function profileProblem(p: ProfileInput, kg: number | null, today: string): string | null {
  const numbers = [p.birthMonth, p.birthYear, p.heightCm, p.goalLow, p.goalHigh];
  const thisYear = toDate(today).getFullYear();
  if (numbers.some((n) => !Number.isFinite(n) || n <= 0) || p.birthYear < 1920 || p.birthYear > thisYear)
    return 'Fill in your birth year, height and goal weights.';
  if (p.heightCm < 120 || p.heightCm > 230) return 'Check your height. It should be between 120 and 230 cm.';
  if (kg !== null && !(kg >= 35 && kg <= 260)) return 'Enter your weight in kilograms, between 35 and 260.';
  if (ageOn(p, today) < 18) return 'This plan is for adults. Under 18, weight loss should be guided by a doctor.';
  if (p.goalLow > p.goalHigh) return 'The first goal weight should be the lower one.';
  if (p.goalHigh > 250) return 'Check your goal weights.';
  const lowest = Math.ceil(minHealthyWeight(p.heightCm));
  if (p.goalLow < lowest) return `For your height, a goal below ${lowest} kg is underweight. Choose ${lowest} or more.`;
  if (kg !== null && p.pace > 0 && kg <= p.goalLow)
    return 'You are already at or below this goal. Choose to maintain, or change the goal.';
  return null;
}
