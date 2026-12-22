import { useId } from 'react';
import { num } from '../core/format';
import type { Nutrients } from '../core/types';

const SIZE = 340;
const MIDDLE = SIZE / 2;
const RIM = 157;
const RIM_LENGTH = 2 * Math.PI * RIM;
const BOWL = 34;

const KATORIS = [
  { key: 'protein', label: 'Protein', color: 'var(--color-dal)', angle: 160 },
  { key: 'fibre', label: 'Fibre', color: 'var(--color-palak)', angle: 113 },
  { key: 'carbs', label: 'Carbs', color: 'var(--color-rice)', angle: 67 },
  { key: 'fat', label: 'Fat', color: 'var(--color-curry)', angle: 20 },
] as const;

const share = (value: number, of: number) => (of > 0 ? Math.max(0, Math.min(1, value / of)) : 0);

/**
 * The day as a steel thali. The rim fills with the calories eaten, and each katori with one nutrient. The number in the
 * middle is what is left. It looks the same in both themes, because steel does.
 */
export function Plate({
  eaten,
  target,
  budget,
  className,
}: {
  eaten: Nutrients;
  target: Nutrients;
  budget: number;
  className?: string;
}) {
  const id = useId();
  const left = Math.round(budget - eaten.kcal);
  const summary = `${num(Math.abs(left))} calories ${left >= 0 ? 'left' : 'over'}. ${KATORIS.map((k) => `${k.label} ${num(eaten[k.key])} of ${num(target[k.key])} grams`).join(', ')}.`;

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={summary}
      className={className}
      fontFamily="inherit"
      textAnchor="middle"
      fill="var(--color-steel-ink)"
    >
      <circle cx={MIDDLE} cy={MIDDLE} r={168} fill="#dfe3dc" />
      <circle cx={MIDDLE} cy={MIDDLE} r={RIM} fill="none" stroke="#c3cac1" strokeWidth={10} />
      <circle
        className="rim-fill"
        cx={MIDDLE}
        cy={MIDDLE}
        r={RIM}
        fill="none"
        stroke="#e79f1c"
        strokeWidth={10}
        strokeLinecap="round"
        strokeDasharray={`${RIM_LENGTH} ${RIM_LENGTH}`}
        strokeDashoffset={RIM_LENGTH * (1 - share(eaten.kcal, budget))}
        opacity={eaten.kcal > 0 ? 1 : 0}
        transform={`rotate(-90 ${MIDDLE} ${MIDDLE})`}
      />
      <circle cx={MIDDLE} cy={MIDDLE} r={147} fill="#f1f3ee" />
      <text x={MIDDLE} y={112} fontSize={64} fontWeight={600} letterSpacing={-2.5}>
        {num(Math.abs(left))}
      </text>
      <text x={MIDDLE} y={139} fontSize={17}>
        {left >= 0 ? 'kcal left' : 'kcal over'}
      </text>
      {KATORIS.map((k) => {
        const x = MIDDLE + 102 * Math.cos((k.angle * Math.PI) / 180);
        const y = MIDDLE + 102 * Math.sin((k.angle * Math.PI) / 180);
        const clip = `${id}-${k.key}`;
        return (
          <g key={k.key}>
            <clipPath id={clip}>
              <circle cx={x} cy={y} r={BOWL} />
            </clipPath>
            <circle cx={x} cy={y} r={BOWL + 4} fill="#c9d0c7" />
            <circle cx={x} cy={y} r={BOWL} fill="#fff" />
            <g clipPath={`url(#${clip})`}>
              <rect
                className="katori-fill"
                x={x - BOWL}
                y={y - BOWL}
                width={BOWL * 2}
                height={BOWL * 2}
                fill={k.color}
                style={{ transform: `translateY(${(1 - share(eaten[k.key], target[k.key])) * BOWL * 2}px)` }}
              />
            </g>
            <text x={x} y={y + 1} fontSize={18} fontWeight={700}>
              {num(eaten[k.key])}g
            </text>
            <text x={x} y={y + 17} fontSize={13.5}>
              {k.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
