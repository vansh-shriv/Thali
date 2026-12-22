'use client';

import { addDays } from '../../core/dates';
import { trend } from '../../core/progress';
import type { Profile } from '../../core/types';
import { WeightChart } from '../progress/weight-chart';

const START = '2026-09-01';
const TODAY = '2026-11-09';
const PROFILE: Profile = {
  birthMonth: 1,
  birthYear: 1995,
  heightCm: 176,
  sex: 'm',
  goalLow: 68,
  goalHigh: 72,
  activity: 1.35,
  pace: 0.5,
  eggs: false,
  startDate: START,
  startWeight: 82,
  kcal: 1900,
  checkedOn: null,
  swaps: {},
};
/** Made-up readings with the kind of day-to-day noise a real scale shows. Loss slows in week four, then recovers. */
const READINGS = [
  82, 81.3, 81.8, 80.9, 81.2, 80.6, 81.1, 80.4, 80.2, 80.8, 80.1, 80.3, 79.9, 80.4, 79.8, 79.4, 79.9, 79.1, 78.6, 79.2,
  78.5, 78.1, 78.7, 77.9,
];

export function ExampleChart() {
  const points = trend(READINGS.map((kg, i) => ({ date: addDays(START, i * 3), kg })));
  return <WeightChart points={points} profile={PROFILE} today={TODAY} days={400} />;
}
