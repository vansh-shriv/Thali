'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { addDays, daysBetween, formatDate } from '../../core/dates';
import { kg } from '../../core/format';
import type { TrendPoint } from '../../core/progress';
import type { Profile } from '../../core/types';

const HEIGHT = 270;
const LEFT = 40;
const RIGHT = 14;
const TOP = 12;
const BOTTOM = 32;
const SHORT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

/** Scale readings as dots, the smoothed trend as a line, and the planned line to compare with */
export function WeightChart({
  points,
  profile,
  today,
  days,
}: {
  points: TrendPoint[];
  profile: Profile;
  today: string;
  days: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<TrendPoint | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const earliest = [profile.startDate, points[0]?.date ?? profile.startDate].sort()[0];
  const from = addDays(today, -days) > earliest ? addDays(today, -days) : earliest;
  const to = addDays(today, Math.max(21, Math.round(daysBetween(from, today) * 0.25)));
  const planned = (date: string) =>
    Math.max(
      Math.min(profile.goalHigh, profile.startWeight),
      profile.startWeight - (profile.pace * Math.max(0, daysBetween(profile.startDate, date))) / 7,
    );
  const shown = points.filter((p) => p.date >= from);

  // The plan bends once, where it reaches the goal
  const planDates = [from, to];
  if (profile.pace > 0) {
    const arrival = addDays(
      profile.startDate,
      Math.round(((profile.startWeight - profile.goalHigh) / profile.pace) * 7),
    );
    if (arrival > from && arrival < to) planDates.splice(1, 0, arrival);
  }

  const values = [...planDates.map(planned), ...shown.flatMap((p) => [p.kg, p.trend])];
  const low = Math.floor(Math.min(...values) - 0.6);
  const high = Math.ceil(Math.max(...values) + 0.4);
  const x = (date: string) => LEFT + (daysBetween(from, date) / daysBetween(from, to)) * (width - LEFT - RIGHT);
  const y = (value: number) => TOP + ((high - value) / (high - low)) * (HEIGHT - TOP - BOTTOM);
  const line = (list: { date: string; value: number }[]) =>
    list.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const step = Math.max(1, Math.ceil((high - low) / 5));
  const ticks = Array.from({ length: Math.floor((high - low) / step) + 1 }, (_, i) => low + i * step);
  const roomForToday = x(today) - LEFT > 80 && width - x(today) > 70;

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!shown.length) return;
    const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setActive(shown.reduce((a, b) => (Math.abs(x(b.date) - at) < Math.abs(x(a.date) - at) ? b : a)));
  };
  const latest = points.at(-1);

  return (
    <div ref={box} className="relative" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={
            latest
              ? `Weight from ${formatDate(from, SHORT)} to ${formatDate(today, SHORT)}. The trend is now ${kg(latest.trend)} kg and the plan expected ${kg(planned(today))} kg.`
              : 'Your planned weight. Weigh in to add your own line.'
          }
          className="block touch-pan-y fill-mute text-[13px]"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={LEFT} x2={width} y1={y(t)} y2={y(t)} className="stroke-line" />
              <text x={0} y={y(t) + 4}>
                {t}
              </text>
            </g>
          ))}
          <text x={LEFT} y={HEIGHT - 6}>
            {formatDate(from, SHORT)}
          </text>
          {roomForToday && (
            <text x={x(today)} y={HEIGHT - 6} textAnchor="middle">
              Today
            </text>
          )}
          <text x={width - 4} y={HEIGHT - 6} textAnchor="end">
            {formatDate(to, SHORT)}
          </text>
          <polyline
            points={line(planDates.map((d) => ({ date: d, value: planned(d) })))}
            className="fill-none stroke-sun"
            strokeWidth={2}
          />
          {active && (
            <line x1={x(active.date)} x2={x(active.date)} y1={TOP} y2={HEIGHT - BOTTOM} className="stroke-mute" />
          )}
          {shown.map((p) => (
            <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r={4} className="fill-mute stroke-paper" strokeWidth={2} />
          ))}
          {shown.length > 1 && (
            <polyline
              points={line(shown.map((p) => ({ date: p.date, value: p.trend })))}
              className="fill-none stroke-act"
              strokeWidth={3}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
        </svg>
      )}
      {active && (
        <p
          className="pointer-events-none absolute top-3.5 rounded-lg bg-ink px-2.5 py-1.5 text-sm leading-snug whitespace-nowrap text-paper"
          style={{ left: Math.max(0, Math.min(width - 150, x(active.date) + 10)) }}
        >
          {formatDate(active.date, SHORT)}
          <br />
          <b className="font-semibold">{kg(active.kg)} kg</b>, trend {kg(active.trend)}
        </p>
      )}
    </div>
  );
}
