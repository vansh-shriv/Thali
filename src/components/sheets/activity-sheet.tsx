'use client';

import { useState } from 'react';
import { MOVES, STRENGTH } from '../../core/activities';
import { dayName } from '../../core/dates';
import { newId, num } from '../../core/format';
import { BURN_SHARE, netBurn } from '../../core/nutrition';
import { currentWeight } from '../../core/progress';
import type { ActivityRecord } from '../../core/types';
import { useApp, useData, useProfile } from '../app-provider';
import { useToast } from '../toaster';
import { Button, Chip, ErrorText, Field, NumberField, readNumber, Sheet } from '../ui';

const OTHER = -1;

export function ActivitySheet() {
  const { store, date, today, close } = useApp();
  const { log } = useData();
  const profile = useProfile();
  const toast = useToast();
  const [move, setMove] = useState(1);
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState('30');
  const [own, setOwn] = useState('');
  const [error, setError] = useState('');

  const mins = Math.min(1440, Math.max(0, readNumber(minutes) || 0));
  const typed = readNumber(own);
  const kcal = Number.isFinite(typed)
    ? Math.round(Math.max(0, Math.min(10_000, typed)))
    : move === OTHER
      ? 0
      : netBurn(MOVES[move].met, currentWeight(log, profile), mins);

  const save = () => {
    if (move === OTHER && !name.trim()) return setError('Give the activity a name.');
    if (!kcal) return setError(move === OTHER ? 'Enter the calories it burnt.' : 'Enter the minutes or the calories.');
    const label = move === OTHER ? name.trim().slice(0, 80) : MOVES[move].name;
    const id = newId();
    const record: ActivityRecord = {
      date,
      name: label,
      minutes: mins,
      kcal,
      strength: label === STRENGTH,
      routine: null,
      lifts: null,
      loggedAt: Date.now(),
    };
    void store.put('activity', id, record);
    close();
    toast(`${label} saved`, () => void store.remove('activity', id));
  };

  return (
    <Sheet
      title={`Add activity, ${dayName(date, today).toLowerCase()}`}
      onClose={close}
      footer={
        <Button className="flex-1" onClick={save}>
          Save
        </Button>
      }
    >
      <div role="group" aria-label="Activity" className="flex flex-wrap gap-2">
        {MOVES.map((m, i) => (
          <Chip key={m.name} on={i === move} onClick={() => setMove(i)}>
            {m.name}
          </Chip>
        ))}
        <Chip on={move === OTHER} onClick={() => setMove(OTHER)}>
          Something else
        </Chip>
      </div>
      <div className="mt-4.5 space-y-3">
        {move === OTHER && (
          <Field label="What was it?" value={name} onValue={setName} maxLength={80} autoComplete="off" />
        )}
        <div className="grid grid-cols-2 items-end gap-3.5">
          <NumberField label="Minutes" whole value={minutes} onValue={setMinutes} />
          <NumberField
            label={move === OTHER ? 'Calories burnt' : 'Calories, if you know them'}
            whole
            value={own}
            onValue={setOwn}
            placeholder={move === OTHER ? '' : 'Blank to estimate'}
          />
        </div>
        <p aria-live="polite">
          <b className="font-semibold">{num(kcal)} kcal burnt.</b> {num(kcal * BURN_SHARE)} kcal is added to your food
          for the day.
        </p>
        <p className="text-sm text-mute">Skip your usual daily walk. It is already in your plan.</p>
        <ErrorText>{error}</ErrorText>
      </div>
    </Sheet>
  );
}
