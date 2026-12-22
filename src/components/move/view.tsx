'use client';

import { useState } from 'react';
import { dayName, daysBetween, formatDate, weekOf } from '../../core/dates';
import { num } from '../../core/format';
import { BURN_SHARE, burntOn } from '../../core/nutrition';
import type { Activity } from '../../core/types';
import { useApp, useData } from '../app-provider';
import { PageHead } from '../shell';
import { useToast } from '../toaster';
import { Button, cx, IconButton } from '../ui';

const PAGE = 10;

export function MoveView() {
  const { store, today, open } = useApp();
  const { log } = useData();
  const toast = useToast();
  const [shown, setShown] = useState(PAGE);

  const history = Object.keys(log)
    .sort()
    .reverse()
    .flatMap((d) => [...log[d].activities].reverse());
  const week = weekOf(today);
  const minutesOn = (d: string) => (log[d]?.activities ?? []).reduce((t, a) => t + a.minutes, 0);
  const minutes = week.map(minutesOn);
  const thisWeek = history.filter((a) => a.date >= week[0] && a.date <= week[6]);
  const strengthDays = new Set(thisWeek.filter((a) => a.strength).map((a) => a.date)).size;
  const last = history.find((a) => a.strength);
  const rest = last ? daysBetween(last.date, today) : 99;
  const next = history.find((a) => a.routine)?.routine === 'A' ? 'B' : 'A';
  const burnt = burntOn(log[today]);

  const remove = (a: Activity) => {
    const { id, ...record } = a;
    void store.remove('activity', id);
    toast(`${a.name} removed`, () => void store.put('activity', id, record));
  };

  return (
    <>
      <PageHead title="Move">
        <Button onClick={() => open({ type: 'activity' })}>Add activity</Button>
      </PageHead>
      <div className="@container mx-auto max-w-[1160px] gutter">
        <div className="grid items-start gap-x-14 gap-y-7 @3xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <div>
            <section className="on-field rounded-2xl bg-field p-5.5 text-on-field">
              <h2 className="text-xl leading-tight font-semibold">
                {rest >= 2
                  ? `Full-body workout ${next} is next`
                  : rest === 1
                    ? 'Rest or walk today'
                    : 'Workout done. Rest up'}
              </h2>
              <p className="mt-1.5 max-w-[62ch] text-on-field-mute">
                {rest >= 2
                  ? 'Three sessions a week with a day between them. Stop each set with two or three reps still in you.'
                  : 'Muscles grow between sessions. A 20 to 30 minute walk is a good rest day.'}
              </p>
              <Button tone="sun" className="mt-4" onClick={() => open({ type: 'workout', routine: next })}>
                Open workout {next}
              </Button>
            </section>

            <section className="py-7">
              <h2 className="text-xl font-semibold">This week</h2>
              <dl className="mt-3 grid grid-cols-3 gap-4">
                <Fact value={`${num(minutes.reduce((a, b) => a + b, 0))} min`} label="of 150 active minutes" />
                <Fact value={String(strengthDays)} label="of 3 strength days" />
                <Fact value={num(thisWeek.reduce((t, a) => t + a.kcal, 0))} label="kcal burnt" />
              </dl>
              <ol
                className="mt-5 grid h-32 grid-cols-7 items-end gap-2 text-center text-[13px]"
                aria-label="Active minutes a day"
              >
                {week.map((d, i) => (
                  <li key={d} className="flex h-full flex-col justify-end gap-1">
                    <span className="sr-only">{formatDate(d, { weekday: 'long' })}: </span>
                    <span className={minutes[i] ? '' : 'invisible'}>{num(minutes[i])}</span>
                    <span
                      className={cx('mx-auto w-full max-w-8.5 rounded-t', minutes[i] ? 'bg-act' : 'bg-line')}
                      style={{
                        height: minutes[i] ? `${Math.max(6, (minutes[i] / Math.max(60, ...minutes)) * 76)}px` : '3px',
                      }}
                    />
                    <span aria-hidden="true" className={d === today ? 'font-bold' : ''}>
                      {formatDate(d, { weekday: 'short' })}
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <section className="border-t border-line pt-4.5">
              <h2 className="text-xl font-semibold">History</h2>
              {history.length === 0 && <p className="py-2.5 text-mute">Your walks and workouts will be listed here.</p>}
              <ul>
                {history.slice(0, shown).map((a) => (
                  <li key={a.id} className="flex min-h-13 items-center gap-2.5 py-1.5">
                    <span className="flex-1 wrap-anywhere">
                      {a.name}
                      <span className="block text-sm leading-snug text-mute">
                        {dayName(a.date, today)}
                        {a.minutes ? `, ${num(a.minutes)} min` : ''}
                      </span>
                    </span>
                    <span className="whitespace-nowrap">{num(a.kcal)} kcal</span>
                    <IconButton
                      icon="close"
                      label={`Remove ${a.name}, ${dayName(a.date, today)}`}
                      onClick={() => remove(a)}
                    />
                  </li>
                ))}
              </ul>
              {history.length > shown && (
                <Button tone="plain" className="-ml-1.5" onClick={() => setShown(shown + PAGE)}>
                  Show more
                </Button>
              )}
            </section>
          </div>

          <div className="divide-y divide-line">
            <section className="pb-5">
              <h2 className="text-xl font-semibold">How burnt calories count</h2>
              <p className="mt-1.5">
                You burnt {num(burnt)} kcal in logged activity today, so {num(burnt * BURN_SHARE)} kcal was added to
                your food for the day.
              </p>
              <p className="mt-2 text-mute">
                Only half is added back because watches, machines and formulas often read high. Your usual daily walk is
                already in your plan, so log only what goes beyond it.
              </p>
            </section>
            <section className="py-5">
              <h2 className="text-xl font-semibold">Getting stronger</h2>
              <p className="mt-1.5 text-mute">
                When you reach the top of the rep range in every set, add the smallest weight you can next time. Write
                the weights down in the workout; they appear again at your next session.
              </p>
              <p className="mt-2 text-mute">
                Mild soreness is normal in the first two weeks. Sharp pain, chest pain or dizziness is not: stop and see
                a doctor.
              </p>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

const Fact = ({ value, label }: { value: string; label: string }) => (
  <div className="flex flex-col-reverse justify-end">
    <dt className="text-sm leading-snug text-mute">{label}</dt>
    <dd className="text-[22px] leading-tight font-semibold">{value}</dd>
  </div>
);
