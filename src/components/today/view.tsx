'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { addServings, asServings, serving } from '../../client/actions';
import { nextStep, type StepAction } from '../../core/coach';
import { addDays, dayName } from '../../core/dates';
import { num, portion } from '../../core/format';
import { ideaItems, nextIdea } from '../../core/ideas';
import { BURN_SHARE, budgetFor, burntOn, eatenOn, sum, targets } from '../../core/nutrition';
import { MEALS, NUTRIENTS, type DayLog, type Entry, type MealKey } from '../../core/types';
import { useApp, useData, usePhotos, useProfile } from '../app-provider';
import { NutrientList } from '../nutrient-row';
import { usePhotoSettings } from '../photos/parts';
import { Plate } from '../plate';
import { SettingsLink } from '../shell';
import { useToast } from '../toaster';
import { Button, Icon, IconButton, PlusButton } from '../ui';

export function TodayView() {
  const { date } = useApp();
  return <Day key={date} />;
}

function Day() {
  const { store, date, setDate, today, open } = useApp();
  const { log } = useData();
  const profile = useProfile();
  const day = log[date];
  const eaten = eatenOn(day);
  const target = targets(profile, profile.kcal);
  useShortcut();

  return (
    <>
      <header className="max-desk:bg-field max-desk:pt-[env(safe-area-inset-top)] max-desk:text-on-field">
        <div className="mx-auto flex max-w-[1160px] items-center gap-1.5 gutter py-4 desk:min-h-19">
          <h1 className="flex-1 text-2xl font-semibold tracking-tight">{dayName(date, today)}</h1>
          <IconButton icon="back" label="Previous day" onClick={() => setDate(addDays(date, -1))} />
          <label
            className="relative grid size-11 flex-none place-items-center rounded-[10px] focus-within:outline-2 focus-within:outline-sun"
            title="Pick a day"
          >
            <span className="sr-only">Pick a day</span>
            <Icon name="calendar" />
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </label>
          <IconButton
            icon="forward"
            label="Next day"
            disabled={date >= today}
            onClick={() => setDate(addDays(date, 1))}
          />
          <SettingsLink />
        </div>
      </header>

      <section className="on-field @container bg-field gutter pt-1 pb-7 text-on-field desk:pt-7">
        <div className="mx-auto grid max-w-[1072px] items-center gap-x-12 gap-y-5 @2xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <Plate
            eaten={eaten}
            target={target}
            budget={budgetFor(profile, day)}
            className="mx-auto block w-full max-w-[380px]"
          />
          <div>
            <Next />
            <dl className="mt-6 flex flex-wrap gap-x-6.5 gap-y-3 border-t border-white/20 pt-4.5">
              <Total label="daily plan" value={num(profile.kcal)} />
              <Total label="from activity" value={`+${num(burntOn(day) * BURN_SHARE)}`} />
              <Total label="eaten" value={num(eaten.kcal)} />
            </dl>
          </div>
        </div>
      </section>

      <div className="@container gutter">
        <div className="mx-auto grid max-w-[1072px] items-start gap-x-14 pt-6 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <div className="divide-y divide-line">
            {MEALS.map((m) => (
              <MealSection
                key={m.key}
                meal={m.key}
                label={m.label}
                entries={(day?.entries ?? []).filter((e) => e.meal === m.key)}
                yesterday={(log[addDays(date, -1)]?.entries ?? []).filter((e) => e.meal === m.key)}
              />
            ))}
          </div>
          <div className="divide-y divide-line @max-4xl:border-t @max-4xl:border-line">
            <Habits
              day={day}
              onWater={(water) => void store.put('day', date, { water })}
              onOpen={(field) => open({ type: 'habit', field })}
            />
            <section className="py-4.5">
              <h2 className="text-xl leading-tight font-semibold">Every nutrient</h2>
              <p className="mt-1 mb-2 text-sm text-mute">
                Aim to reach each amount. Added sugar, saturated fat and sodium are limits to stay under.
              </p>
              <NutrientList
                names={NUTRIENTS.filter((n) => n.key !== 'kcal').map((n) => n.key)}
                eaten={eaten}
                target={target}
              />
            </section>
          </div>
        </div>
      </div>
    </>
  );
}

const Total = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-col-reverse">
    <dt className="text-sm text-on-field-mute">{label}</dt>
    <dd className="text-[22px] leading-tight font-semibold">{value}</dd>
  </div>
);

/** The one thing to do now */
function Next() {
  const { store, date, setDate, today, open } = useApp();
  const { log } = useData();
  const profile = useProfile();
  const toast = useToast();
  const router = useRouter();
  const [ideas, setIdeas] = useState<Partial<Record<MealKey, number>>>({});
  const step = nextStep({ log, profile, date, today, now: useClock(), ideas });

  const run = (action: StepAction) => {
    switch (action.kind) {
      case 'add-food':
        return open({ type: 'food', meal: action.meal });
      case 'open-plan':
        return router.push('/eat');
      case 'weigh':
        return open({ type: 'weigh' });
      case 'water':
        return void store.put('day', date, { water: (log[date]?.water ?? 0) + 1 });
      case 'go-to-date':
        return setDate(action.date);
      case 'eat-idea':
        return addServings(
          store,
          toast,
          date,
          action.meal,
          ideaItems(action.meal, action.idea).map((i) => serving(i.food, i.qty)),
        );
      case 'next-idea':
        return setIdeas({ ...ideas, [action.meal]: nextIdea(action.meal, action.idea, profile.eggs) });
    }
  };
  return (
    <div aria-live="polite">
      <h2 className="text-[clamp(1.5rem,3vw,2rem)] leading-[1.12] font-semibold tracking-tight text-balance">
        {step.title}
      </h2>
      <p className="mt-2 max-w-[52ch] text-on-field-mute">{step.body}</p>
      <div className="mt-4.5 flex flex-wrap items-center gap-2">
        <Button tone="sun" onClick={() => run(step.action)}>
          {step.action.label}
        </Button>
        {step.secondary && (
          <Button tone="plain-on-field" onClick={() => run(step.secondary!)}>
            {step.secondary.label}
          </Button>
        )}
      </div>
    </div>
  );
}

/** The current time, refreshed often enough for advice that depends on the hour */
function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5 * 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function MealSection({
  meal,
  label,
  entries,
  yesterday,
}: {
  meal: MealKey;
  label: string;
  entries: Entry[];
  yesterday: Entry[];
}) {
  const { store, date, open } = useApp();
  const toast = useToast();
  const total = sum(entries);
  return (
    <section className="py-4.5" aria-label={label}>
      <div className="flex min-h-11 items-center gap-2.5">
        <h2 className="flex-1 text-xl leading-tight font-semibold">{label}</h2>
        {entries.length > 0 && (
          <span className="text-mute max-sm:text-sm">
            {num(total.kcal)} kcal, {num(total.protein)} g protein
          </span>
        )}
        {!entries.length && yesterday.length > 0 && (
          <Button tone="plain" onClick={() => addServings(store, toast, date, meal, asServings(yesterday))}>
            Repeat yesterday
          </Button>
        )}
        <PlusButton label={`Add to ${label.toLowerCase()}`} onClick={() => open({ type: 'food', meal })} />
      </div>
      {entries.length > 0 && (
        <ul>
          {entries.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="flex min-h-13 w-full items-center gap-2.5 py-1.5 text-left"
                onClick={() => open({ type: 'entry', id: e.id })}
              >
                <span className="min-w-0 flex-1 wrap-anywhere">
                  {e.name}
                  <span className="block text-sm leading-snug text-mute">{portion(e.qty, e.unit)}</span>
                </span>
                <span className="text-right whitespace-nowrap">
                  {num(e.per.kcal * e.qty)}
                  <span className="sr-only"> kcal</span>
                  <span className="block text-sm leading-snug text-mute">{num(e.per.protein * e.qty)} g protein</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Habits({
  day,
  onWater,
  onOpen,
}: {
  day: DayLog | undefined;
  onWater: (glasses: number) => void;
  onOpen: (field: 'steps' | 'sleep') => void;
}) {
  const water = day?.water ?? 0;
  const tile = 'flex flex-col rounded-xl bg-soft p-3 text-left';
  const note = 'text-sm leading-snug text-mute';
  return (
    <section className="py-4.5">
      <h2 className="text-xl leading-tight font-semibold">Daily habits</h2>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button type="button" className={tile} onClick={() => onWater(Math.min(60, water + 1))}>
          <span className={note}>Water</span>
          <b className="text-xl font-semibold">{num(water * 0.25, 2)} L</b>
          <span className={note}>of 3 L, add a glass</span>
        </button>
        <button type="button" className={tile} onClick={() => onOpen('steps')}>
          <span className={note}>Steps</span>
          <b className="text-xl font-semibold">{num(day?.steps)}</b>
          <span className={note}>aim for 8,000</span>
        </button>
        <button type="button" className={tile} onClick={() => onOpen('sleep')}>
          <span className={note}>Sleep</span>
          <b className="text-xl font-semibold">{num(day?.sleep, 1)} h</b>
          <span className={note}>aim for 7 to 8</span>
        </button>
        <PhotoTile className={tile} note={note} />
      </div>
      {water > 0 && (
        <Button tone="plain" className="mt-1 -ml-1.5" onClick={() => onWater(water - 1)}>
          Remove a glass
        </Button>
      )}
    </section>
  );
}

/** Whether the day has its progress photos. It never shows one. */
function PhotoTile({ className, note }: { className: string; note: string }) {
  const { date, today, open } = useApp();
  const { list, status } = usePhotos();
  const { poses } = usePhotoSettings();
  const taken = list.filter((photo) => photo.date === date).length;
  let state = date === today ? 'Not yet' : 'None';
  if (taken) state = taken < poses.length ? `${taken} of ${poses.length}` : 'Done';
  // Empty for the moment it takes to look, rather than a wrong answer
  else if (status === 'opening') state = '\u00a0';
  return (
    <button type="button" className={className} onClick={() => open({ type: 'photos', date })}>
      <span className={note}>Photos</span>
      <b className="text-xl font-semibold">{state}</b>
      <span className={note}>{poses.length === 1 ? 'one a day' : `${poses.length} sides, once a day`}</span>
    </button>
  );
}

/** Home screen shortcuts open the app at an address like /today?add=food */
function useShortcut() {
  const { open } = useApp();
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('add');
    if (!wanted) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (wanted === 'food') open({ type: 'food' });
    if (wanted === 'weight') open({ type: 'weigh' });
  }, [open]);
}
