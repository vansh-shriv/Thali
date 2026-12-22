'use client';

import { useState } from 'react';
import { num } from '../../core/format';
import { Plate } from '../plate';
import { SAMPLE_FOODS, SAMPLE_KCAL, SAMPLE_TARGET, sampleEaten } from '../sample-plate';
import { cx } from '../ui';

const FOODS = ['roti', 'dal', 'rice', 'paneer', 'mixveg', 'curd', 'salad', 'banana'];
const SHORT: Record<string, string> = {
  roti: 'Roti',
  dal: 'Dal',
  rice: 'Rice',
  paneer: 'Paneer',
  mixveg: 'Sabzi',
  curd: 'Curd',
  salad: 'Salad',
  banana: 'Banana',
};

/** The product itself, working: tap foods and watch the thali fill */
export function TryIt() {
  const [counts, setCounts] = useState(SAMPLE_FOODS);
  const started = Object.values(counts).some(Boolean);
  return (
    <div>
      <Plate
        eaten={sampleEaten(counts)}
        target={SAMPLE_TARGET}
        budget={SAMPLE_KCAL}
        className="mx-auto block w-full max-w-[440px]"
      />
      <div className="mt-5 flex flex-wrap justify-center gap-2" role="group" aria-label="Add food to the thali">
        {FOODS.map((id) => {
          const n = counts[id] ?? 0;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setCounts({ ...counts, [id]: n + 1 })}
              className={cx(
                'min-h-11 touch-manipulation rounded-full px-4 font-medium transition-colors',
                n ? 'bg-sun text-steel-ink' : 'bg-white/14 text-on-field',
              )}
            >
              {SHORT[id]}
              {n > 0 && ` × ${n}`}
            </button>
          );
        })}
      </div>
      <p className="mt-3 min-h-11 text-center text-sm text-on-field-mute">
        Tap what you ate. This is an example plan of {num(SAMPLE_KCAL)} kcal.{' '}
        {started && (
          <button
            type="button"
            className="min-h-11 font-semibold text-on-field underline underline-offset-2"
            onClick={() => setCounts({})}
          >
            Clear the plate
          </button>
        )}
      </p>
    </div>
  );
}
