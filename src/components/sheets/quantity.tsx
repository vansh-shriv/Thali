'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { num } from '../../core/format';
import { MEALS, NUTRIENTS, type MealKey, type Nutrients } from '../../core/types';
import { Chip, IconButton, readNumber } from '../ui';

const trim = (n: number, digits = 2) => String(+n.toFixed(digits));

/** Keeps "how many units" and "how many grams" in step with each other */
export function useQuantity(initial: number, gramsPerUnit: number) {
  const [text, setText] = useState(trim(initial));
  const [grams, setGrams] = useState(gramsPerUnit ? trim(initial * gramsPerUnit, 0) : '');
  const value = readNumber(text);
  const set = (next: string) => {
    setText(next);
    const n = readNumber(next);
    if (gramsPerUnit && Number.isFinite(n)) setGrams(trim(n * gramsPerUnit, 0));
  };
  return {
    text,
    grams,
    value,
    ok: value > 0 && value <= 100,
    set,
    step: (by: number) => set(trim(Math.max(0, Math.min(100, (Number.isFinite(value) ? value : 0) + by)))),
    setGrams: (next: string) => {
      setGrams(next);
      const n = readNumber(next);
      if (Number.isFinite(n)) setText(trim(n / gramsPerUnit, 3));
    },
  };
}
export type Quantity = ReturnType<typeof useQuantity>;

export function QuantityPicker({
  quantity,
  unit,
  gramsPerUnit,
}: {
  quantity: Quantity;
  unit: string;
  gramsPerUnit: number;
}) {
  const id = useId();
  return (
    <div className="my-2 flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex items-center gap-2">
        <IconButton icon="minus" label="Less" className="bg-soft" onClick={() => quantity.step(-0.5)} />
        <input
          aria-label={`Number of ${unit}`}
          type="text"
          inputMode="decimal"
          data-autofocus
          className="field-input w-20! text-center"
          value={quantity.text}
          onChange={(e) => quantity.set(e.target.value)}
          onFocus={(e) => e.target.select()}
        />
        <IconButton icon="plus" label="More" className="bg-soft" onClick={() => quantity.step(0.5)} />
        <span>× {unit}</span>
      </div>
      {gramsPerUnit > 0 && (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="text"
            inputMode="numeric"
            className="field-input w-22!"
            value={quantity.grams}
            onChange={(e) => quantity.setGrams(e.target.value)}
          />
          <label htmlFor={id}>{/ml/.test(unit) ? 'ml' : 'grams'}</label>
        </div>
      )}
    </div>
  );
}

export function MealChips({ value, onChange }: { value: MealKey; onChange: (meal: MealKey) => void }) {
  const row = useRef<HTMLDivElement>(null);
  // Dinner is off the edge of a phone, so bring the chosen meal into view when the panel opens
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (chosen) row.current!.scrollLeft = chosen.offsetLeft - row.current!.offsetLeft - 60;
  }, []);
  return (
    <div ref={row} role="group" aria-label="Meal" className="-mx-5 scroll-row px-5 py-1">
      {MEALS.map((m) => (
        <Chip key={m.key} on={m.key === value} onClick={() => onChange(m.key)}>
          {m.label}
        </Chip>
      ))}
    </div>
  );
}

/** Every nutrient for the amount chosen */
export function NutritionFacts({ per, qty }: { per: Nutrients; qty: number }) {
  const n = Number.isFinite(qty) ? qty : 0;
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-6 text-[15px]">
      {NUTRIENTS.map(({ key, label, unit }) => (
        <div key={key} className="flex justify-between gap-2 border-t border-line py-1.5">
          <dt>{label}</dt>
          <dd className="whitespace-nowrap">
            {num(per[key] * n, key === 'kcal' ? 0 : 1)} {unit}
          </dd>
        </div>
      ))}
    </dl>
  );
}
