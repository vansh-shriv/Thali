'use client';

import { useState } from 'react';
import { addServings, serving } from '../../client/actions';
import { weekday } from '../../core/dates';
import { FOOD } from '../../core/foods';
import { num, times } from '../../core/format';
import { describeItem, IDEAS, nextIdea, picksFor, planDay, TRADES } from '../../core/ideas';
import { sum, targets } from '../../core/nutrition';
import { MEALS } from '../../core/types';
import { useApp, useData, useProfile } from '../app-provider';
import { PageHead } from '../shell';
import { useToast } from '../toaster';
import { Button, cx } from '../ui';

const DAYS = [
  { index: 1, name: 'Monday' },
  { index: 2, name: 'Tuesday' },
  { index: 3, name: 'Wednesday' },
  { index: 4, name: 'Thursday' },
  { index: 5, name: 'Friday' },
  { index: 6, name: 'Saturday' },
  { index: 0, name: 'Sunday' },
];

const HABITS = [
  [
    'Protein at every meal',
    'Aim for 20 to 30 g each time. On a vegetarian diet it has to be planned, so choose the dal, soya, paneer or curd first.',
  ],
  [
    'Watch the oil, not just the roti',
    'One extra tablespoon of oil or ghee is about 135 kcal, more than a roti. Leave the oil that floats on top.',
  ],
  [
    'Raise fibre slowly',
    'If you eat little now, add a bit more each week and drink more water, or you will feel bloated.',
  ],
  ['Do not drink your calories', 'Cut sugar in chai first. Three sweet cups a day can add 60 kcal and 15 g of sugar.'],
  ['Plan one meal out a week', 'Log it, enjoy it, and return to normal at the next meal.'],
  [
    'Keep B12 in sight',
    'It comes from milk, curd, paneer and eggs. Ask a doctor about a blood test if you rarely eat them.',
  ],
];

export function EatView() {
  const { store, today, open } = useApp();
  const { features } = useData();
  const profile = useProfile();
  const toast = useToast();
  const now = weekday(today);
  const [day, setDay] = useState(now);
  const picks = picksFor(day, profile.eggs, profile.swaps);
  const { meals, total } = planDay(picks, profile.kcal);
  const goal = targets(profile, profile.kcal);

  return (
    <>
      <PageHead title="What to eat">
        {features.ai && (
          <Button tone="soft" onClick={() => open({ type: 'coach' })}>
            Ask the coach
          </Button>
        )}
      </PageHead>
      <div className="mx-auto max-w-[1160px] gutter">
        <div role="group" aria-label="Day of the week" className="grid grid-cols-7 gap-1.5">
          {DAYS.map((d) => (
            <button
              key={d.index}
              type="button"
              aria-pressed={d.index === day}
              onClick={() => setDay(d.index)}
              className={cx(
                'min-h-11.5 touch-manipulation rounded-[10px] text-[15px]',
                d.index === day ? 'bg-act font-semibold text-on-act' : 'bg-soft font-medium',
              )}
            >
              <span aria-hidden="true">{d.name.slice(0, 3)}</span>
              <span className="sr-only">{d.index === now ? `${d.name}, today` : d.name}</span>
            </button>
          ))}
        </div>
        <p className="mt-4.5 mb-3.5">
          <b className="font-semibold">
            {num(total.kcal)} kcal, {num(total.protein)} g protein, {num(total.fibre)} g fibre.
          </b>{' '}
          <span className="text-mute">
            Your targets are {num(goal.kcal)}, {num(goal.protein)} and {num(goal.fibre)}. Roti and rice amounts are
            already adjusted for you.
          </span>
        </p>

        {MEALS.map(({ key, label }) => {
          const idea = IDEAS[key][picks[key]];
          const s = sum(meals[key]);
          return (
            <section
              key={key}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 gap-y-1.5 border-t border-line py-5 sm:grid-cols-[120px_minmax(0,1fr)_auto]"
            >
              <h2 className="font-semibold text-mute max-sm:col-span-2">{label}</h2>
              <div>
                <h3 className="text-xl leading-tight font-semibold">{idea.title}</h3>
                <ul className="my-2 flex flex-wrap gap-x-4.5 gap-y-1">
                  {meals[key].map((i) => (
                    <li key={i.food.id}>{describeItem(i)}</li>
                  ))}
                </ul>
                <p className="text-mute">{idea.tip}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    tone="soft"
                    aria-label={`Swap ${label.toLowerCase()}`}
                    onClick={() =>
                      void store.put('profile', 'me', {
                        swaps: { ...profile.swaps, [`${day}${key}`]: nextIdea(key, picks[key], profile.eggs) },
                      })
                    }
                  >
                    Swap
                  </Button>
                  {day === now && (
                    <Button
                      tone="plain"
                      aria-label={`I ate this for ${label.toLowerCase()}`}
                      onClick={() =>
                        addServings(
                          store,
                          toast,
                          today,
                          key,
                          meals[key].map((i) => serving(i.food, i.qty)),
                        )
                      }
                    >
                      I ate this
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-right whitespace-nowrap">
                <b className="font-semibold">{num(s.kcal)}</b> kcal
                <span className="block text-sm text-mute">{num(s.protein)} g protein</span>
              </p>
            </section>
          );
        })}

        <section className="border-t border-line py-8">
          <h2 className="text-xl font-semibold">No plan in front of you? Build this plate</h2>
          <p className="text-mute">It works in a mess, at home or in a restaurant. Start with the vegetables.</p>
          <div className="mt-3.5 mb-1.5 flex min-h-23 overflow-hidden rounded-[14px] text-sm leading-snug text-steel-ink">
            {[
              ['flex-[2] bg-palak', 'Half the plate', 'Salad and sabzi'],
              ['flex-[1.1] bg-dal', 'A quarter', 'Dal, chana, soya, paneer'],
              ['flex-1 bg-rice', 'A quarter', '2 roti or 1 katori rice'],
            ].map(([style, size, foods]) => (
              <p key={foods} className={cx('p-3', style)}>
                <b className="block font-semibold">{size}</b>
                {foods}
              </p>
            ))}
          </div>
          <p className="text-mute">Add a katori of curd on the side.</p>
          <div className="mt-5 grid gap-x-9 gap-y-5.5 sm:grid-cols-2 xl:grid-cols-3">
            {HABITS.map(([title, text]) => (
              <div key={title}>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-0.5 text-mute">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-line pt-8">
          <h2 className="text-xl font-semibold">Easy trades</h2>
          <table className="mt-2 w-full border-collapse text-left">
            <thead className="sr-only">
              <tr>
                <th>Instead of</th>
                <th>Have</th>
                <th>Saves</th>
              </tr>
            </thead>
            <tbody>
              {TRADES.map(([a, q, b, r]) => (
                <tr key={a} className="border-t border-line align-baseline first:border-0">
                  <td className="py-2.5 pr-3 text-mute">{times(q, FOOD[a].name).replace(/^1 × /, '')}</td>
                  <td className="py-2.5 pr-3">{times(r, FOOD[b].name).replace(/^1 × /, '')}</td>
                  <td className="py-2.5 text-right font-semibold whitespace-nowrap">
                    {num(FOOD[a].per.kcal * q - FOOD[b].per.kcal * r)} kcal less
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
