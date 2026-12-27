import type { Metadata } from 'next';
import Link from 'next/link';
import { ExampleChart } from '../components/landing/example-chart';
import { TryIt } from '../components/landing/try-it';
import { SAMPLE_KCAL } from '../components/sample-plate';
import { buttonClass } from '../components/style';
import { FOODS } from '../core/foods';
import { num } from '../core/format';
import { IDEAS, picksFor, planDay } from '../core/ideas';
import { sum } from '../core/nutrition';
import { MEALS } from '../core/types';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const MONDAY = 1;
const picks = picksFor(MONDAY, false);
const plan = planDay(picks, SAMPLE_KCAL);

const FACTS = [
  [
    'Counted in roti and katoris',
    `${FOODS.length} everyday foods, from litti and sattu to idli and dhokla, in the portions people serve. Scan a packet, copy a label, or repeat yesterday’s lunch in one tap.`,
  ],
  [
    'Works without signal',
    'Log in a basement mess or on a train. Entries are saved on your phone and reach your other devices when you are back online.',
  ],
  [
    'Exercise counts, carefully',
    'Walks, sports and two full-body workouts are built in. Only half of what you burn is added back, because machines and watches often read high.',
  ],
  [
    'Your log is yours',
    'Download it as a spreadsheet or a backup whenever you like, and delete your account and everything in it yourself. There are no ads and no trackers.',
  ],
  [
    'See the change, day by day',
    'Take photos of your front, back and sides on your own: a timer counts down, a voice tells you when to turn, and an outline makes them line up. Later, play them as one film. They stay on your phone. Nothing is uploaded, and no AI looks at them.',
  ],
];
const LIMITS = [
  'Set a target below 1,500 kcal a day for men or 1,200 for women.',
  'Accept a goal weight that is underweight for your height.',
  'Tell you to skip meals after a big day.',
  'Judge a week by one morning on the scale.',
];

export default function Landing() {
  return (
    <>
      <header className="on-field bg-field text-on-field">
        <div className="mx-auto flex max-w-[1240px] items-center gap-3 gutter pt-[calc(1.25rem+env(safe-area-inset-top))]">
          <span className="flex-1 text-2xl font-bold tracking-tight">Thali</span>
          <Link href="/sign-in" className={buttonClass('plain-on-field')}>
            Sign in
          </Link>
        </div>
      </header>

      <main>
        <div className="on-field bg-field text-on-field">
          <section className="mx-auto grid max-w-[1240px] items-center gap-x-16 gap-y-10 gutter pt-9 pb-14 desk:grid-cols-2 desk:pt-12 desk:pb-20">
            <div>
              <h1 className="text-[clamp(2.5rem,6vw,4.25rem)] leading-[1.02] font-semibold tracking-[-0.035em] text-balance">
                Lose weight on the food you already eat
              </h1>
              <p className="mt-5 max-w-[46ch] text-lg text-on-field-mute">
                Thali turns dal, roti and sabzi into a daily calorie and protein plan, tells you what to eat next, and
                corrects itself from your own scale every week.
              </p>
              <Link href="/sign-up" className={buttonClass('sun', 'mt-7 min-h-13 px-6 text-lg')}>
                Create an account
              </Link>
            </div>
            <TryIt />
          </section>
        </div>

        <section className="mx-auto grid max-w-[1240px] items-center gap-x-16 gap-y-8 gutter py-16 desk:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] desk:py-24">
          <div>
            <h2 className="text-[clamp(1.75rem,3.5vw,2.75rem)] leading-[1.08] font-semibold tracking-tight text-balance">
              A plan that checks its own maths
            </h2>
            <p className="mt-4 text-mute">
              Most trackers pick a calorie target from a formula and leave it there. The formula can easily be a few
              hundred calories out for you. Thali compares what you ate with what your weight really did, then adjusts
              your target by at most 150 kcal at a time.
            </p>
            <p className="mt-3 text-mute">If you are losing too fast, it tells you to eat more.</p>
          </div>
          <figure>
            <ExampleChart />
            <figcaption className="mt-2 text-sm text-mute">
              Example data. Dots are single mornings on the scale, the green line is the trend, and the yellow line is
              the plan.
            </figcaption>
          </figure>
        </section>

        <section className="border-y border-line bg-card">
          <div className="mx-auto max-w-[1240px] gutter py-16 desk:py-20">
            <h2 className="text-[clamp(1.75rem,3.5vw,2.75rem)] leading-[1.08] font-semibold tracking-tight">
              A Monday on {num(SAMPLE_KCAL)} calories
            </h2>
            <p className="mt-3 max-w-[60ch] text-mute">
              {num(plan.total.protein)} g of protein and {num(plan.total.fibre)} g of fibre, all vegetarian and mostly
              things a hostel mess or home kitchen already makes. Swap any meal you do not like.
            </p>
            <ol className="mt-9 grid gap-x-7 gap-y-6 sm:grid-cols-2 desk:grid-cols-5">
              {MEALS.map(({ key, label }) => {
                const total = sum(plan.meals[key]);
                return (
                  <li key={key} className="border-t-2 border-act pt-3">
                    <p className="text-sm text-mute">{label}</p>
                    <h3 className="mt-0.5 text-lg leading-snug font-semibold">{IDEAS[key][picks[key]].title}</h3>
                    <p className="mt-1.5 text-mute">
                      {num(total.kcal)} kcal, {num(total.protein)} g protein
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1240px] gap-x-16 gap-y-12 gutter py-16 desk:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] desk:py-24">
          <dl className="grid content-start gap-x-12 gap-y-8 sm:grid-cols-2">
            {FACTS.map(([title, text]) => (
              <div key={title} className="sm:last:odd:col-span-2">
                <dt className="text-xl leading-snug font-semibold">{title}</dt>
                <dd className="mt-1.5 text-mute">{text}</dd>
              </div>
            ))}
          </dl>
          <div className="border-line max-desk:border-t max-desk:pt-10 desk:border-l desk:pl-12">
            <h2 className="text-xl leading-snug font-semibold">What it will never do</h2>
            <ul className="mt-3 space-y-3 text-mute">
              {LIMITS.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="on-field bg-field text-on-field">
        <div className="mx-auto max-w-[1240px] gutter pt-14 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <p className="text-[clamp(1.75rem,3.5vw,2.75rem)] leading-[1.08] font-semibold tracking-tight">
              Start with your next meal
            </p>
            <Link href="/sign-up" className={buttonClass('sun', 'min-h-13 px-6 text-lg')}>
              Create an account
            </Link>
          </div>
          <div className="mt-12 flex flex-wrap gap-x-7 gap-y-2 border-t border-white/20 pt-5 text-sm text-on-field-mute">
            <p className="flex-1 basis-80">General guidance for healthy adults, not medical advice.</p>
            <Link href="/privacy" className="underline-offset-2 hover:underline">
              Privacy
            </Link>
            <Link href="/terms" className="underline-offset-2 hover:underline">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    </>
  );
}
