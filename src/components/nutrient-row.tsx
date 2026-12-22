import { num } from '../core/format';
import { NUTRIENTS, type NutrientInfo, type NutrientKey, type Nutrients } from '../core/types';
import { Bar, cx } from './ui';

const info = (key: NutrientKey) => NUTRIENTS.find((n) => n.key === key) as NutrientInfo;

export function NutrientRow({ name, eaten, target }: { name: NutrientKey; eaten: Nutrients; target: Nutrients }) {
  const { label, unit, kind } = info(name);
  const value = eaten[name];
  const goal = target[name];
  const over = kind === 'limit' && value > goal;
  return (
    <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 py-2.5 text-[15px]">
      <span>{label}</span>
      <span className={cx(over ? 'font-semibold text-bad' : 'text-mute')}>
        {num(value, goal < 10 ? 1 : 0)} {kind === 'limit' ? 'of max' : 'of'} {num(goal, 1)} {unit}
      </span>
      <Bar
        className="col-span-2 bg-soft"
        value={value / goal}
        tone={over ? 'bad' : kind === 'limit' ? 'mute' : 'act'}
      />
    </div>
  );
}

export function NutrientList({ names, eaten, target }: { names: NutrientKey[]; eaten: Nutrients; target: Nutrients }) {
  return names.map((n) => <NutrientRow key={n} name={n} eaten={eaten} target={target} />);
}
