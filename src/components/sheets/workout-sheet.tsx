'use client';

import { useState } from 'react';
import { ROUTINES, routineName, STRENGTH_MET } from '../../core/activities';
import { newId } from '../../core/format';
import { netBurn } from '../../core/nutrition';
import { currentWeight } from '../../core/progress';
import type { ActivityRecord, Lift, RoutineKey } from '../../core/types';
import { useApp, useData, useProfile } from '../app-provider';
import { useToast } from '../toaster';
import { Button, ErrorText, Field, NumberField, readNumber, Segmented, Sheet } from '../ui';

export function WorkoutSheet({ initialRoutine }: { initialRoutine: RoutineKey }) {
  const [routine, setRoutine] = useState(initialRoutine);
  return <Workout key={routine} routine={routine} onRoutine={setRoutine} />;
}

function Workout({ routine, onRoutine }: { routine: RoutineKey; onRoutine: (r: RoutineKey) => void }) {
  const { store, date, close } = useApp();
  const { log } = useData();
  const profile = useProfile();
  const toast = useToast();
  const [lifts, setLifts] = useState<Record<string, Lift>>({});
  const [minutes, setMinutes] = useState('40');
  const [error, setError] = useState('');
  const last =
    Object.keys(log)
      .sort()
      .reverse()
      .flatMap((d) => log[d].activities)
      .find((a) => a.routine === routine)?.lifts ?? {};
  const change = (i: number, part: Partial<Lift>) =>
    setLifts((l) => ({ ...l, [i]: { ...(l[i] ?? { kg: '', reps: '' }), ...part } }));

  const save = () => {
    const mins = readNumber(minutes);
    if (!(mins >= 1 && mins <= 300)) return setError('Enter how long it took, between 1 and 300 minutes.');
    const done = Object.fromEntries(
      Object.entries(lifts)
        .map(([i, l]) => [i, { kg: l.kg.trim().slice(0, 12), reps: l.reps.trim().slice(0, 40) }])
        .filter(([, l]) => typeof l === 'object' && (l.kg || l.reps)),
    );
    const id = newId();
    const record: ActivityRecord = {
      date,
      name: routineName(routine),
      minutes: Math.round(mins),
      kcal: netBurn(STRENGTH_MET, currentWeight(log, profile), mins),
      strength: true,
      routine,
      lifts: Object.keys(done).length ? done : null,
      loggedAt: Date.now(),
    };
    void store.put('activity', id, record);
    close();
    toast('Workout saved', () => void store.remove('activity', id));
  };

  return (
    <Sheet
      tall
      title={routineName(routine)}
      onClose={close}
      footer={
        <Button className="flex-1" onClick={save}>
          Save workout
        </Button>
      }
    >
      <Segmented
        label="Workout"
        value={routine}
        onChange={onRoutine}
        options={[
          { value: 'A', label: 'Workout A' },
          { value: 'B', label: 'Workout B' },
        ]}
      />
      <p className="mt-3.5 mb-2 text-mute">Warm up for five minutes. Rest 60 to 90 seconds between sets.</p>
      {ROUTINES[routine].map((x, i) => {
        const before = last[i];
        const was = [before?.kg && `${before.kg} kg`, before?.reps].filter(Boolean).join(', ');
        return (
          <fieldset key={x.name} className="border-t border-line py-4">
            <legend className="float-left w-full">
              <span className="flex justify-between gap-3">
                <b className="font-semibold">{x.name}</b>
                <span className="whitespace-nowrap">{x.sets}</span>
              </span>
              <span className="block text-sm text-mute">
                {x.cue}
                {was && `. Last time: ${was}`}
              </span>
            </legend>
            <div className="clear-both grid grid-cols-2 gap-3.5 pt-2.5">
              <NumberField
                label="Weight, kg"
                value={lifts[i]?.kg ?? ''}
                onValue={(kg) => change(i, { kg })}
                placeholder={before?.kg || 'Bodyweight'}
                maxLength={12}
              />
              <Field
                label="Reps or seconds a set"
                value={lifts[i]?.reps ?? ''}
                onValue={(reps) => change(i, { reps })}
                placeholder={before?.reps || '12, 11, 10'}
                maxLength={40}
                autoComplete="off"
              />
            </div>
          </fieldset>
        );
      })}
      <NumberField label="Total minutes" whole value={minutes} onValue={setMinutes} />
      <ErrorText>{error}</ErrorText>
    </Sheet>
  );
}
