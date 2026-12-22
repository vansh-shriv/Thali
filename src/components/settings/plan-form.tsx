'use client';

import { useMemo, useState } from 'react';
import { num } from '../../core/format';
import { ACTIVITY_LEVELS, minHealthyWeight, PACES, planKcal, profileProblem, targets } from '../../core/nutrition';
import { forecast } from '../../core/progress';
import type { Profile } from '../../core/types';
import { Button, ErrorText, NumberField, readNumber, Segmented, SelectField } from '../ui';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
].map((label, i) => ({ value: i + 1, label }));
const SEXES = [
  { value: 'm', label: 'Male' },
  { value: 'f', label: 'Female' },
] as const;
const DIETS = [
  { value: 'no', label: 'Vegetarian, no eggs' },
  { value: 'yes', label: 'Vegetarian, with eggs now and then' },
] as const;
const text = (n: number | undefined) => (n === undefined ? '' : String(+n.toFixed(1)));

export type PlanDraft = Omit<Profile, 'startDate' | 'checkedOn' | 'swaps'>;

type Props = {
  /** The saved plan, or nothing for someone new */
  profile: Profile | null;
  /** Their trend weight, once there is one. It is measured, so it is shown rather than asked for. */
  weight?: number;
  today: string;
  submit: string;
  onSubmit: (plan: PlanDraft) => void;
};

/** The questions behind a plan, with the result worked out as they are answered */
export function PlanForm({ profile, weight, today, submit, onSubmit }: Props) {
  const inches = profile ? Math.round(profile.heightCm / 2.54) : undefined;
  const [month, setMonth] = useState(profile?.birthMonth ?? 1);
  const [year, setYear] = useState(text(profile?.birthYear));
  const [unit, setUnit] = useState<'ft' | 'cm'>('ft');
  const [feet, setFeet] = useState(inches ? String(Math.floor(inches / 12)) : '');
  const [inch, setInch] = useState(inches ? String(inches % 12) : '');
  const [cm, setCm] = useState(text(profile?.heightCm));
  const [kilos, setKilos] = useState('');
  const [sex, setSex] = useState<'m' | 'f'>(profile?.sex ?? 'm');
  const [low, setLow] = useState(text(profile?.goalLow));
  const [high, setHigh] = useState(text(profile?.goalHigh));
  const [activity, setActivity] = useState<number>(profile?.activity ?? 1.35);
  const [pace, setPace] = useState<number>(profile?.pace ?? 0.5);
  const [eggs, setEggs] = useState<'yes' | 'no'>(profile?.eggs ? 'yes' : 'no');
  const [tried, setTried] = useState(false);

  const height = unit === 'cm' ? readNumber(cm) : (readNumber(feet) * 12 + (readNumber(inch) || 0)) * 2.54;
  const now = weight ?? readNumber(kilos);
  const plan = useMemo(() => {
    const draft = {
      birthMonth: month,
      birthYear: readNumber(year),
      heightCm: +height.toFixed(1),
      sex,
      goalLow: readNumber(low),
      goalHigh: readNumber(high),
      activity,
      pace,
      eggs: eggs === 'yes',
    };
    const problem = profileProblem(draft, now, today);
    return problem ? { problem } : { problem: null, draft, ...planKcal(draft, now, today) };
  }, [month, year, height, sex, low, high, activity, pace, eggs, now, today]);

  // Point out what is wrong once everything has been filled in, rather than while someone is still typing
  const complete =
    [year, unit === 'cm' ? cm : feet, low, high, weight === undefined ? kilos : 'x'].every((v) => v.trim() !== '') &&
    year.trim().length >= 4;
  const healthy =
    height >= 120 && height <= 230
      ? { from: Math.ceil(minHealthyWeight(height)), to: Math.floor(23 * (height / 100) ** 2) }
      : null;

  return (
    <form
      noValidate
      className="space-y-4.5"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (plan.problem === null)
          onSubmit({ ...plan.draft, startWeight: profile?.startWeight ?? +now.toFixed(1), kcal: plan.kcal });
      }}
    >
      <div className="grid grid-cols-2 items-end gap-3.5">
        <SelectField label="Birth month" value={month} options={MONTHS} onValue={setMonth} />
        <NumberField
          label="Birth year"
          whole
          value={year}
          onValue={setYear}
          maxLength={4}
          placeholder="2000"
          autoComplete="bday-year"
        />
      </div>
      <SelectField label="Sex, used by the calorie formula" value={sex} options={SEXES} onValue={setSex} />
      <div className="grid grid-cols-2 items-end gap-3.5">
        {unit === 'cm' ? (
          <NumberField label="Height, cm" value={cm} onValue={setCm} placeholder="170" />
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <NumberField label="Height, ft" whole value={feet} onValue={setFeet} placeholder="5" />
            <NumberField label="inches" value={inch} onValue={setInch} placeholder="7" />
          </div>
        )}
        <Segmented
          label="Height unit"
          value={unit}
          onChange={setUnit}
          options={[
            { value: 'ft', label: 'Feet' },
            { value: 'cm', label: 'cm' },
          ]}
        />
      </div>
      {weight === undefined ? (
        <NumberField
          label="Weight today, kg"
          value={kilos}
          onValue={setKilos}
          placeholder="75"
          hint="Step on a scale if you can. Everything starts from this number."
        />
      ) : (
        <p>
          Your trend weight is <b className="font-semibold">{num(weight, 1)} kg</b>. Weigh in to change it.
        </p>
      )}
      <div>
        <div className="grid grid-cols-2 gap-3.5">
          <NumberField
            label="Goal weight from, kg"
            value={low}
            onValue={setLow}
            placeholder={healthy ? String(Math.round(healthy.to * 0.93)) : ''}
          />
          <NumberField label="to, kg" value={high} onValue={setHigh} placeholder={healthy ? String(healthy.to) : ''} />
        </div>
        {healthy && (
          <p className="mt-1.5 text-sm text-mute">
            For your height, {healthy.from} to {healthy.to} kg is the healthy range by Asian cut-offs.
          </p>
        )}
      </div>
      <SelectField label="A normal day" value={activity} options={ACTIVITY_LEVELS} onValue={setActivity} />
      <SelectField label="Pace" value={pace} options={PACES} onValue={setPace} />
      <SelectField label="Food" value={eggs} options={DIETS} onValue={setEggs} />

      <div aria-live="polite">
        {plan.problem === null && (
          <Preview
            draft={plan.draft}
            kcal={plan.kcal}
            maintenance={plan.maintenance}
            atFloor={plan.atFloor}
            weight={now}
          />
        )}
        <ErrorText>{plan.problem !== null && (complete || tried) ? plan.problem : ''}</ErrorText>
      </div>
      <Button type="submit">{submit}</Button>
    </form>
  );
}

type PreviewProps = {
  draft: Pick<Profile, 'goalLow' | 'goalHigh' | 'sex' | 'pace'>;
  kcal: number;
  maintenance: number;
  atFloor: boolean;
  weight: number;
};

function Preview({ draft, kcal, maintenance, atFloor, weight }: PreviewProps) {
  const goal = targets(draft, kcal);
  const eta = forecast(draft, weight);
  const months = (days: number) => Math.max(1, Math.round(days / 30.4));
  return (
    <div className="rounded-2xl bg-field px-5 py-4.5 text-on-field">
      <p className="text-4xl leading-tight font-semibold tracking-tight">{num(kcal)} kcal a day</p>
      <p className="mt-1 text-on-field-mute">
        {num(goal.protein)} g protein and at least {num(goal.fibre)} g fibre.{' '}
        {draft.pace > 0
          ? `You use about ${num(maintenance)} kcal a day, so this is ${num(maintenance - kcal)} less.`
          : 'This should hold your weight steady.'}
        {eta &&
          ` ${num(draft.goalHigh, 1)} kg could take ${months(eta.soonDays) === months(eta.lateDays) ? `about ${months(eta.lateDays)}` : `${months(eta.soonDays)} to ${months(eta.lateDays)}`} months.`}
        {atFloor && ' This is the lowest target the app sets, so your loss will be slower than the pace you chose.'}
      </p>
    </div>
  );
}
