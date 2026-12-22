import { FOOD } from '../core/foods';
import { sum, targets } from '../core/nutrition';
import { Plate } from './plate';

/** An invented day, for pages that show the plate before anyone has signed in */
export const SAMPLE_KCAL = 2000;
export const SAMPLE_TARGET = targets({ goalLow: 68, goalHigh: 72, sex: 'm' }, SAMPLE_KCAL);
export const SAMPLE_FOODS: Record<string, number> = { roti: 2, dal: 1 };
export const sampleEaten = (foods: Record<string, number>) =>
  sum(Object.entries(foods).map(([id, qty]) => ({ per: FOOD[id].per, qty })));

export const SamplePlate = ({ className }: { className?: string }) => (
  <Plate eaten={sampleEaten(SAMPLE_FOODS)} target={SAMPLE_TARGET} budget={SAMPLE_KCAL} className={className} />
);
