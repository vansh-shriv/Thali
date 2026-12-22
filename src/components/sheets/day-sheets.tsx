'use client';

import { useState } from 'react';
import { dayName } from '../../core/dates';
import { kg } from '../../core/format';
import { planKcal } from '../../core/nutrition';
import { weighIns } from '../../core/progress';
import { useApp, useData, useProfile } from '../app-provider';
import { useToast } from '../toaster';
import { Button, ErrorText, NumberField, readNumber, Sheet } from '../ui';

const UNUSUAL_KG = 5;

export function WeighSheet() {
  const { store, date, today, close } = useApp();
  const { log } = useData();
  const profile = useProfile();
  const toast = useToast();
  const day = log[date];
  const last =
    weighIns(log)
      .filter((p) => p.date <= date)
      .at(-1)?.kg ?? profile.startWeight;
  const [weight, setWeight] = useState(day?.weight ? String(day.weight) : '');
  const [waist, setWaist] = useState(day?.waist ? String(day.waist) : '');
  const [error, setError] = useState('');
  const [sure, setSure] = useState<number | null>(null);

  const save = () => {
    const w = readNumber(weight);
    const c = readNumber(waist);
    if (Number.isNaN(w) && Number.isNaN(c)) return setError('Enter your weight in kilograms.');
    if (weight.trim() && !(w >= 35 && w <= 260)) return setError('Enter your weight in kilograms, between 35 and 260.');
    if (waist.trim() && !(c >= 40 && c <= 220)) return setError('Check the waist number. It should be in centimetres.');
    if (Math.abs(w - last) > UNUSUAL_KG && sure !== w) {
      setSure(w);
      return setError(
        `That is ${kg(Math.abs(w - last))} kg away from your last weigh-in. Press Save again if it is right.`,
      );
    }
    void store.put('day', date, { ...(w ? { weight: +w.toFixed(1) } : {}), ...(c ? { waist: +c.toFixed(1) } : {}) });
    // A better reading on the first day replaces the one from setup, and the plan with it
    if (w && date === profile.startDate)
      void store.put('profile', 'me', {
        startWeight: +w.toFixed(1),
        ...(profile.checkedOn ? {} : { kcal: planKcal(profile, w, today).kcal }),
      });
    close();
    toast('Weigh-in saved');
  };

  return (
    <Sheet
      title={`Weigh in, ${dayName(date, today).toLowerCase()}`}
      onClose={close}
      footer={
        <Button className="flex-1" onClick={save}>
          Save
        </Button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="space-y-3"
      >
        <div className="grid grid-cols-2 gap-3.5">
          <NumberField label="Weight, kg" value={weight} onValue={setWeight} placeholder={kg(last)} data-autofocus />
          <NumberField label="Waist, cm (optional)" value={waist} onValue={setWaist} />
        </div>
        <p className="text-sm text-mute">
          Salt, sleep, workouts and late dinners can shift the scale by a kilo or two overnight. Watch the trend line.
          Measure your waist at the navel every two weeks.
        </p>
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}

const HABIT = {
  steps: {
    title: 'Steps',
    label: 'Steps for the day',
    max: 200_000,
    note: 'Steps are for the habit only. They are not added to your calories, so a logged walk is never counted twice.',
  },
  sleep: {
    title: 'Sleep',
    label: 'Hours slept',
    max: 24,
    note: 'Short nights raise hunger the next day. Seven to eight hours suits most adults.',
  },
};

export function HabitSheet({ field }: { field: 'steps' | 'sleep' }) {
  const { store, date, close } = useApp();
  const { log } = useData();
  const before = log[date]?.[field];
  const [text, setText] = useState(before ? String(before) : '');
  const [error, setError] = useState('');
  const { title, label, max, note } = HABIT[field];

  const save = () => {
    const n = text.trim() ? readNumber(text) : null;
    if (n !== null && !(n >= 0 && n <= max))
      return setError(`Enter a number from 0 to ${max.toLocaleString('en-IN')}.`);
    void store.put('day', date, { [field]: n === null ? null : field === 'steps' ? Math.round(n) : +n.toFixed(2) });
    close();
  };
  return (
    <Sheet
      title={title}
      onClose={close}
      footer={
        <Button className="flex-1" onClick={save}>
          Save
        </Button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="space-y-3"
      >
        <NumberField label={label} whole={field === 'steps'} value={text} onValue={setText} data-autofocus />
        <p className="text-sm text-mute">{note}</p>
        <ErrorText>{error}</ErrorText>
      </form>
    </Sheet>
  );
}
