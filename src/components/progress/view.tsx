'use client';

import Link from 'next/link';
import { useState } from 'react';
import { addDays, daysBetween, formatDate } from '../../core/dates';
import { kg, num } from '../../core/format';
import { bmi, eatenOn, kcalFloor, targets, zeroNutrients } from '../../core/nutrition';
import {
  currentWeight,
  forecast,
  nextMilestone,
  review,
  REVIEW_NEEDS,
  trend,
  weighIns,
  type Review,
} from '../../core/progress';
import { NUTRIENTS, type Log } from '../../core/types';
import { useApp, useData, useProfile } from '../app-provider';
import { NutrientList } from '../nutrient-row';
import { ProgressPhotos } from '../photos/section';
import { PageHead } from '../shell';
import { useToast } from '../toaster';
import { Bar, Button, buttonClass, Chip, cx, IconButton } from '../ui';
import { WeightChart } from './weight-chart';

const RANGES = [
  { label: '1 month', days: 30 },
  { label: '3 months', days: 90 },
  { label: 'All', days: 100_000 },
];
const MONTH: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' };
const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

export function ProgressView() {
  const { today, open } = useApp();
  const { log } = useData();
  const profile = useProfile();
  const [range, setRange] = useState(90);

  const points = trend(weighIns(log));
  const now = currentWeight(log, profile);
  const lost = profile.startWeight - now;
  const check = review(log, profile, today);
  const milestone = nextMilestone(profile, now);
  const eta = forecast(profile, now, check.ready ? check.perWeek : undefined);
  const mass = bmi(now, profile.heightCm);
  const waists = Object.keys(log)
    .sort()
    .filter((d) => log[d].waist)
    .map((d) => log[d].waist!);
  const expected = Math.min(
    profile.startWeight - profile.goalHigh,
    (profile.pace * daysBetween(profile.startDate, today)) / 7,
  );

  return (
    <>
      <PageHead title="Progress">
        <Button onClick={() => open({ type: 'weigh' })}>Weigh in</Button>
      </PageHead>
      <div className="@container mx-auto max-w-[1160px] gutter">
        <div className="grid items-start gap-x-14 gap-y-6 @2xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <div>
            <p className="text-[clamp(2.75rem,8vw,4.25rem)] leading-none font-semibold tracking-[-0.04em]">
              {Math.abs(lost) < 0.05 ? '0.0' : kg(Math.abs(lost))} kg
            </p>
            <p className="mt-1.5">
              <b className="font-semibold">
                {lost >= -0.05 ? 'lost' : 'gained'} since {formatDate(profile.startDate, SHORT)}.
              </b>{' '}
              <span className="text-mute">
                {points.length < 2
                  ? 'Your trend starts after a few weigh-ins.'
                  : profile.pace > 0
                    ? `The plan expected about ${kg(Math.max(0, expected))} kg by now. This uses your trend, not one day on the scale.`
                    : 'This uses your trend, not one day on the scale.'}
              </span>
            </p>
          </div>
          <div className="space-y-2">
            <p>
              {milestone ? (
                <>
                  <b className="font-semibold">Next milestone: {kg(milestone.kg)} kg.</b>{' '}
                  <span className="text-mute">
                    {kg(now - milestone.kg)} kg to go.
                    {milestone.first &&
                      ' Losing the first 5% is already linked with better blood pressure and blood sugar.'}
                  </span>
                </>
              ) : (
                <>
                  <b className="font-semibold">You are in your goal range.</b>{' '}
                  {profile.pace > 0 && (
                    <span className="text-mute">
                      Switch your pace to maintain in{' '}
                      <Link href="/settings" className="underline underline-offset-2">
                        settings
                      </Link>
                      .
                    </span>
                  )}
                </>
              )}
            </p>
            {eta && (
              <p className="text-mute">
                {num(profile.goalHigh, 1)} kg is likely between {formatDate(addDays(today, eta.soonDays), MONTH)} and{' '}
                {formatDate(addDays(today, eta.lateDays), MONTH)},{' '}
                {eta.measured ? 'at your measured rate' : 'at your planned pace'}. Loss usually slows, so the later date
                is the safer bet.
              </p>
            )}
          </div>
        </div>

        <section className="mt-7">
          <div className="mb-2 flex items-center gap-2">
            <h2 className="flex-1 text-xl font-semibold">Weight</h2>
            <div role="group" aria-label="Time range" className="flex gap-2">
              {RANGES.map((r) => (
                <Chip key={r.days} on={range === r.days} onClick={() => setRange(r.days)}>
                  {r.label}
                </Chip>
              ))}
            </div>
          </div>
          <WeightChart points={points} profile={profile} today={today} days={range} />
          <p className="mt-1 flex flex-wrap gap-x-4.5 gap-y-1 text-sm text-mute">
            <Key className="h-[3px] w-4 rounded-full bg-act">Trend</Key>
            <Key className="size-[7px] rounded-full bg-mute">Scale</Key>
            <Key className="h-[3px] w-4 rounded-full bg-sun">Plan</Key>
          </p>
          <dl className="my-5.5 grid grid-cols-2 gap-4.5 sm:grid-cols-4">
            <Fact value={`${kg(now)} kg`} label="trend weight" />
            <Fact value={mass.toFixed(1)} label="BMI, healthy is 18.5 to 23" />
            <Fact
              value={
                check.ready
                  ? `${check.perWeek > 0 ? '+' : '\u2212'}${Math.abs(check.perWeek).toFixed(2)} kg`
                  : 'Not yet'
              }
              label="change a week, measured"
            />
            <Fact
              value={waists.length ? `${num(waists.at(-1), 1)} cm` : 'Not added'}
              label={
                waists.length > 1
                  ? `waist, ${num(Math.abs(waists[0] - waists.at(-1)!), 1)} cm ${waists.at(-1)! <= waists[0] ? 'less' : 'more'} than at first`
                  : `waist, aim under ${profile.sex === 'm' ? 90 : 80}`
              }
            />
          </dl>
          {points.length > 0 && <WeighInList points={points} />}
        </section>

        <ProgressPhotos />

        <div className="mt-7 grid items-start gap-x-14 gap-y-8 @3xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <div className="space-y-8">
            <CheckIn check={check} />
            <Consistency log={log} />
          </div>
          <LastWeek log={log} />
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

const Key = ({ className, children }: { className: string; children: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span aria-hidden="true" className={className} />
    {children}
  </span>
);

function WeighInList({ points }: { points: ReturnType<typeof trend> }) {
  const { store } = useApp();
  const toast = useToast();
  const [all, setAll] = useState(false);
  const newest = [...points].reverse();
  return (
    <details>
      <summary className="flex min-h-11 items-center font-semibold text-act">All weigh-ins</summary>
      <ul>
        {(all ? newest : newest.slice(0, 30)).map((p) => (
          <li key={p.date} className="flex min-h-13 items-center gap-2.5">
            <span className="flex-1">{formatDate(p.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            <span>
              {kg(p.kg)} kg <span className="text-sm text-mute">trend {kg(p.trend)}</span>
            </span>
            <IconButton
              icon="close"
              label={`Remove weigh-in, ${formatDate(p.date, SHORT)}`}
              onClick={() => {
                void store.put('day', p.date, { weight: null });
                toast('Weigh-in removed', () => void store.put('day', p.date, { weight: p.kg }));
              }}
            />
          </li>
        ))}
      </ul>
      {!all && newest.length > 30 && (
        <Button tone="plain" className="-ml-1.5" onClick={() => setAll(true)}>
          Show all {newest.length}
        </Button>
      )}
    </details>
  );
}

/** The weekly review. It says what the numbers mean and offers at most one change. */
function CheckIn({ check }: { check: Review }) {
  const { store, today } = useApp();
  const profile = useProfile();
  const toast = useToast();
  const card = (title: string, text: React.ReactNode, action?: React.ReactNode) => (
    <section className="on-field rounded-2xl bg-field p-5.5 text-on-field">
      <h2 className="text-xl leading-tight font-semibold">{title}</h2>
      <div className="mt-1.5 max-w-[62ch] space-y-1.5 text-on-field-mute">{text}</div>
      {action}
    </section>
  );

  if (profile.pace === 0)
    return card(
      'You are maintaining',
      <p>Keep weighing in once or twice a week. If your trend climbs by 2 kg, go back to a gentle pace.</p>,
      <Link href="/settings" className={buttonClass('sun', 'mt-4')}>
        Change my pace
      </Link>,
    );

  if (!check.ready)
    return card(
      'Your first check-in is on its way',
      <>
        <p>
          It compares what you ate with what your weight did, then corrects your calories. It needs{' '}
          {REVIEW_NEEDS.loggedDays} full days of food and {REVIEW_NEEDS.weighIns} weigh-ins spread over{' '}
          {REVIEW_NEEDS.span} days. So far you have {num(check.loggedDays)} and {num(check.weighIns)}.
        </p>
        <p>The first week often looks dramatic. Much of that is water, so it is left out later.</p>
      </>,
      <Bar className="mt-3.5 bg-white/20" tone="sun" value={check.progress} />,
    );

  const facts = `You ate about ${num(check.eaten)} kcal a day and ${check.perWeek <= 0 ? 'lost' : 'gained'} ${Math.abs(check.perWeek).toFixed(2)} kg a week, so your body uses about ${num(check.burn)} kcal.`;
  if (profile.checkedOn && daysBetween(profile.checkedOn, today) < 7)
    return card(
      'Checked in, all set',
      <p>
        {facts} Your next check-in opens on {formatDate(addDays(profile.checkedOn, 7))}.
      </p>,
    );

  const finish = (label: string) => (
    <Button
      tone="sun"
      className="mt-4"
      onClick={() => {
        void store.put('profile', 'me', { kcal: check.next, checkedOn: today });
        toast(
          `Check-in saved. Your target is ${num(check.next)} kcal`,
          () => void store.put('profile', 'me', { kcal: profile.kcal, checkedOn: profile.checkedOn }),
        );
      }}
    >
      {label}
    </Button>
  );
  if (check.next === profile.kcal)
    return card(
      'Keep going, no change needed',
      <p>
        {facts}{' '}
        {profile.kcal <= kcalFloor(profile.sex) && check.perWeek > -0.1
          ? 'You are at the lowest target this app sets. Add walking instead of eating less, and see a doctor if nothing moves for a month.'
          : 'That is close to your chosen pace.'}
      </p>,
      finish('Finish check-in'),
    );
  const more = check.next > profile.kcal;
  return card(
    `${more ? 'Eat a little more' : 'Trim a little'}: ${num(check.next)} kcal`,
    <p>
      {facts}{' '}
      {more
        ? check.tooFast
          ? 'You are losing faster than 1% a week, which risks muscle.'
          : 'You are losing faster than planned.'
        : 'That is slower than your chosen pace. Oil, drinks and weekend meals are the entries that usually go missing, so check those first.'}
    </p>,
    finish(`Use ${num(check.next)}`),
  );
}

/** Four weeks of days, filled where food was logged. It counts what was done and never scolds about gaps. */
function Consistency({ log }: { log: Log }) {
  const { today, setDate } = useApp();
  const days = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27));
  const logged = days.filter((d) => log[d]?.entries.length);
  return (
    <section>
      <h2 className="text-xl font-semibold">Days logged</h2>
      <p className="text-mute">
        {logged.length
          ? `${logged.length} of the last 28 days. Most of the benefit comes from logging most days, not every day.`
          : 'Each day you log food fills a square.'}
      </p>
      <ol className="mt-3 grid max-w-md grid-cols-7 gap-1.5">
        {days.map((d) => {
          const on = Boolean(log[d]?.entries.length);
          return (
            <li key={d}>
              <Link
                href="/today"
                onClick={() => setDate(d)}
                aria-label={`${formatDate(d)}, ${on ? 'logged' : 'nothing logged'}`}
                className={cx(
                  'grid h-9 place-items-center rounded-lg text-sm',
                  on ? 'bg-act text-on-act' : 'bg-soft text-mute',
                  d === today && 'outline-2 outline-offset-2 outline-sun',
                )}
              >
                {Number(d.slice(8))}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function LastWeek({ log }: { log: Log }) {
  const { today } = useApp();
  const profile = useProfile();
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const eaten = week.map((d) => eatenOn(log[d]));
  const logged = eaten.filter((e) => e.kcal > 0);
  const average = zeroNutrients();
  for (const e of logged) for (const { key } of NUTRIENTS) average[key] += e[key] / logged.length;
  const top = Math.max(profile.kcal * 1.25, ...eaten.map((e) => e.kcal));
  const BARS = 118;

  return (
    <section>
      <h2 className="text-xl font-semibold">Last 7 days</h2>
      <p className="text-mute">
        {logged.length
          ? `${num(average.kcal)} kcal a day on average. The line is your plan, ${num(profile.kcal)}.`
          : 'Log a few meals and your week shows up here.'}
      </p>
      <div className="relative mt-3">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 border-t-2 border-sun"
          style={{ top: BARS - (profile.kcal / top) * BARS }}
        />
        <ol className="grid grid-cols-7 gap-2 text-center text-[13px]">
          {week.map((d, i) => (
            <li key={d}>
              <span className="sr-only">{formatDate(d, { weekday: 'long' })}: </span>
              <span className="flex items-end justify-center" style={{ height: BARS }}>
                <span
                  className={cx('w-full max-w-8.5 rounded-t', eaten[i].kcal ? 'bg-act' : 'bg-line')}
                  style={{ height: eaten[i].kcal ? Math.max(4, (eaten[i].kcal / top) * BARS) : 3 }}
                />
              </span>
              <span aria-hidden="true" className="mt-1 block">
                {formatDate(d, { weekday: 'short' })}
              </span>
              <b className="font-semibold">
                {eaten[i].kcal ? num(eaten[i].kcal) : <span className="sr-only">nothing logged</span>}
              </b>
            </li>
          ))}
        </ol>
      </div>
      {logged.length > 0 && (
        <div className="mt-3.5">
          <NutrientList
            names={['protein', 'fibre', 'sugar', 'sodium']}
            eaten={average}
            target={targets(profile, profile.kcal)}
          />
        </div>
      )}
    </section>
  );
}
