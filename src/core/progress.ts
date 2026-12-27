import { addDays, daysBetween } from './dates';
import { BURN_SHARE, burntOn, eatenOn, KCAL_PER_KG, kcalFloor } from './nutrition';
import type { Log, Profile } from './types';

export type WeighIn = { date: string; kg: number };
export type TrendPoint = WeighIn & { trend: number };

export function weighIns(log: Log): WeighIn[] {
  return Object.keys(log)
    .sort()
    .flatMap((date) => (log[date].weight ? [{ date, kg: log[date].weight }] : []));
}

/** Smoothed weight. Each day it moves a fifth of the way to the scale, so water swings barely show. */
export function trend(points: WeighIn[]): TrendPoint[] {
  let value = 0;
  let last: string | null = null;
  return points.map((p) => {
    value = last === null ? p.kg : value + (p.kg - value) * (1 - 0.8 ** Math.max(1, daysBetween(last, p.date)));
    last = p.date;
    return { ...p, trend: value };
  });
}

/** The trend on any day, read off the line between two weigh-ins. Null for someone who never weighed in. */
export function trendOn(points: TrendPoint[], date: string): number | null {
  if (!points.length) return null;
  const next = points.findIndex((p) => p.date >= date);
  if (next < 1) return (next === 0 ? points[0] : points.at(-1)!).trend;
  const [a, b] = [points[next - 1], points[next]];
  return a.trend + ((b.trend - a.trend) * daysBetween(a.date, date)) / daysBetween(a.date, b.date);
}

/** The waist measurement closest to a day, if there is one within ten days of it */
export function waistNear(log: Log, date: string): number | null {
  const away = (d: string) => Math.abs(daysBetween(d, date));
  const [nearest] = Object.keys(log)
    .filter((d) => log[d].waist && away(d) <= 10)
    .sort((a, b) => away(a) - away(b));
  return nearest ? log[nearest].waist : null;
}

export const currentWeight = (log: Log, profile: Pick<Profile, 'startWeight'>) =>
  trend(weighIns(log)).at(-1)?.trend ?? profile.startWeight;

/** Least-squares slope in kg a day */
export function slope(points: WeighIn[]): number {
  const n = points.length;
  if (n < 2) return 0;
  const xs = points.map((p) => daysBetween(points[0].date, p.date));
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = points.reduce((a, p) => a + p.kg, 0) / n;
  let top = 0;
  let bottom = 0;
  xs.forEach((x, i) => {
    top += (x - mx) * (points[i].kg - my);
    bottom += (x - mx) ** 2;
  });
  return bottom ? top / bottom : 0;
}

export const REVIEW_NEEDS = { weighIns: 4, span: 12, loggedDays: 10 };
const FULL_DAY_KCAL = 800;

export type Review =
  | { ready: false; weighIns: number; loggedDays: number; span: number; progress: number }
  | { ready: true; perWeek: number; eaten: number; burn: number; next: number; tooFast: boolean };

/**
 * The weekly check-in. It compares what was eaten with what the scale did over the last three weeks, works out how
 * much energy the body really uses, and returns the calorie target that gives the chosen pace. The first week is left
 * out once there is enough later data, because much of that loss is water. A step is never more than 150 kcal.
 */
export function review(log: Log, profile: Profile, today: string): Review {
  const settled = addDays(profile.startDate, 7);
  const recent = addDays(today, -21);
  let from = recent > profile.startDate ? recent : profile.startDate;
  if (daysBetween(settled, today) >= REVIEW_NEEDS.span && settled > from) from = settled;

  const points = weighIns(log).filter((p) => p.date >= from && p.date <= today);
  const span = points.length ? daysBetween(points[0].date, points.at(-1)!.date) : 0;
  const logged = Object.keys(log).filter((d) => d >= from && d < today && eatenOn(log[d]).kcal >= FULL_DAY_KCAL);

  if (points.length < REVIEW_NEEDS.weighIns || span < REVIEW_NEEDS.span || logged.length < REVIEW_NEEDS.loggedDays) {
    const share = (have: number, need: number) => Math.min(have, need) / need;
    return {
      ready: false,
      weighIns: points.length,
      loggedDays: logged.length,
      span,
      progress:
        share(logged.length, REVIEW_NEEDS.loggedDays) * 0.5 +
        share(points.length, REVIEW_NEEDS.weighIns) * 0.2 +
        share(span, REVIEW_NEEDS.span) * 0.3,
    };
  }

  const perDay = slope(points);
  const mean = (f: (d: string) => number) => logged.reduce((t, d) => t + f(d), 0) / logged.length;
  const eaten = mean((d) => eatenOn(log[d]).kcal);
  const givenBack = mean((d) => burntOn(log[d]) * BURN_SHARE);
  const burn = eaten - perDay * KCAL_PER_KG;
  const ideal = burn - givenBack - (profile.pace * KCAL_PER_KG) / 7;
  const step = Math.max(-150, Math.min(150, ideal - profile.kcal));
  let next = Math.max(kcalFloor(profile.sex), Math.round((profile.kcal + step) / 10) * 10);
  if (Math.abs(next - profile.kcal) < 50) next = profile.kcal;
  return { ready: true, perWeek: perDay * 7, eaten, burn, next, tooFast: -perDay * 7 > points.at(-1)!.kg * 0.01 };
}

/** When the top of the goal range is likely, as a range of days from now */
export function forecast(profile: Pick<Profile, 'goalHigh' | 'pace'>, kg: number, measuredPerWeek?: number) {
  const left = kg - profile.goalHigh;
  if (left <= 0) return null;
  const measured = measuredPerWeek !== undefined && measuredPerWeek < -0.1;
  const rate = measured ? -measuredPerWeek : profile.pace;
  if (!rate) return null;
  return { left, soonDays: Math.ceil((left / rate) * 7), lateDays: Math.ceil((left / (rate * 0.65)) * 7), measured };
}

/** The next weight worth celebrating: 5% down, halfway from there, then the goal */
export function nextMilestone(
  profile: Pick<Profile, 'startWeight' | 'goalHigh'>,
  kg: number,
): { kg: number; first: boolean } | null {
  const five = profile.startWeight * 0.95;
  const steps = [five, (five + profile.goalHigh) / 2]
    .filter((s) => s > profile.goalHigh + 0.5)
    .concat(profile.goalHigh);
  const next = steps.find((s) => kg > s);
  return next === undefined ? null : { kg: next, first: next === five };
}
