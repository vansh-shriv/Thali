'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { addServings, serving, type Serving } from '../../client/actions';
import { messageOf, post } from '../../client/api';
import { preparePhoto, type PreparedPhoto } from '../../client/photo';
import { readPhoto, type PhotoReading } from '../../client/photo-reading';
import { asFood, lastingId, oftenEaten, searchFoods, starterFoods } from '../../client/search';
import type { ScannedFood } from '../../core/barcode';
import { mealAt } from '../../core/coach';
import { newId, num } from '../../core/format';
import { sum, zeroNutrients } from '../../core/nutrition';
import {
  mealLabel,
  NUTRIENTS,
  type Food,
  type FoodRecord,
  type MealItem,
  type MealKey,
  type MealRecord,
  type NutrientKey,
  type WithId,
} from '../../core/types';
import { useApp, useData } from '../app-provider';
import { useToast } from '../toaster';
import { Button, ErrorText, Field, IconButton, NumberField, PlusButton, readNumber, Segmented, Sheet } from '../ui';
import { PhotoPicker } from './photo-picker';
import { MealChips, NutritionFacts, QuantityPicker, useQuantity } from './quantity';
import { ScanEffect, SWEEP } from './scan-effect';

// The camera code is only downloaded by people who scan
const Scanner = dynamic(() => import('./scanner').then((m) => m.Scanner), {
  ssr: false,
  loading: () => <p className="py-6 text-mute">Opening the camera</p>,
});

type Tab = 'search' | 'estimate' | 'scan' | 'own';
type Picked = { food: Food; own: boolean; scanned?: ScannedFood };

export function FoodSheet({ initialMeal }: { initialMeal?: MealKey }) {
  const { store, date, today, close } = useApp();
  const { features } = useData();
  const toast = useToast();
  const [meal, setMeal] = useState<MealKey>(() => initialMeal ?? (date === today ? mealAt(new Date()) : 'breakfast'));
  const [tab, setTab] = useState<Tab>('search');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Picked | null>(null);

  const add = (servings: (Serving | MealItem)[]) => addServings(store, toast, date, meal, servings);
  const addFood = (food: Food, qty: number) => add([{ ...serving(food, qty), foodId: lastingId(food) }]);
  const target = mealLabel(meal).toLowerCase();

  if (picked)
    return (
      <PickedFood
        picked={picked}
        meal={meal}
        onMeal={setMeal}
        onBack={() => setPicked(null)}
        onAdd={(food, qty) => {
          setPicked(null);
          setTab('search');
          addFood(food, qty);
        }}
      />
    );

  const tabs: { value: Tab; label: string }[] = [
    { value: 'search', label: 'Search' },
    ...(features.ai ? [{ value: 'estimate' as const, label: 'Photo or text' }] : []),
    { value: 'scan', label: 'Barcode' },
    { value: 'own', label: 'New food' },
  ];
  return (
    <Sheet tall title="Add food" onClose={close}>
      <MealChips value={meal} onChange={setMeal} />
      <div className="my-2.5">
        <Segmented label="How to add" value={tab} onChange={setTab} options={tabs} />
      </div>
      {tab === 'search' && (
        <SearchTab
          meal={meal}
          query={query}
          onQuery={setQuery}
          onPick={(food, own) => setPicked({ food, own })}
          onQuick={(food) => addFood(food, 1)}
          onItems={add}
        />
      )}
      {tab === 'estimate' && (
        <EstimateTab
          target={target}
          onAdd={(items) => {
            add(items);
            close();
          }}
        />
      )}
      {tab === 'scan' && (
        <Scanner
          onFood={(food) => setPicked({ food: { ...food, id: '' }, own: false, scanned: food })}
          onKnown={(food) => setPicked({ food, own: true })}
          onLabel={() => setTab('own')}
        />
      )}
      {tab === 'own' && (
        <NewFoodTab
          target={target}
          onSaved={(food) => {
            addFood(food, 1);
            setTab('search');
            setQuery('');
          }}
        />
      )}
    </Sheet>
  );
}

/* ---- Search ---- */

type SearchProps = {
  meal: MealKey;
  query: string;
  onQuery: (q: string) => void;
  onPick: (food: Food, own: boolean) => void;
  onQuick: (food: Food) => void;
  onItems: (items: MealItem[]) => void;
};

function SearchTab({ meal, query, onQuery, onPick, onQuick, onItems }: SearchProps) {
  const { today } = useApp();
  const { log, foods, features } = useData();
  const own = useMemo(() => foods.map(asFood), [foods]);
  const ownIds = useMemo(() => new Set(own.map((f) => f.id)), [own]);
  const typed = useDeferredValue(query.trim());
  // Fixed while the sheet is open, so rows do not jump as foods are added
  const [often] = useState(() => oftenEaten(log, meal, today, own));

  const list = typed
    ? searchFoods(typed, own).slice(0, 50)
    : [
        ...new Map(
          [...often.slice(0, 15), ...own, ...(often.length < 6 ? starterFoods() : [])].map((f) => [f.id, f]),
        ).values(),
      ].slice(0, 50);

  return (
    <>
      <input
        type="search"
        className="field-input"
        placeholder="Search roti, dal, paneer"
        aria-label="Search foods"
        autoComplete="off"
        enterKeyHint="search"
        data-autofocus
        value={query}
        onChange={(e) => onQuery(e.target.value)}
      />
      {!typed && <SavedMeals meal={meal} onAdd={onItems} />}
      <h3 className="pt-4 pb-1.5 font-semibold text-mute">
        {typed
          ? `${list.length || 'No'} ${list.length === 1 ? 'match' : 'matches'}`
          : often.length
            ? 'Often eaten'
            : 'Common foods'}
      </h3>
      {list.length === 0 ? (
        <p>
          Nothing here is called “{typed}”.{' '}
          {features.ai
            ? 'Use “Photo or text” for an estimate, or add it under “New food”.'
            : 'Add it under “New food”.'}
        </p>
      ) : (
        <ul>
          {list.map((f) => (
            <li key={f.id} className="flex items-center gap-2 border-t border-line">
              <button
                type="button"
                className="min-h-14.5 min-w-0 flex-1 py-1.5 text-left wrap-anywhere"
                onClick={() => onPick(f, ownIds.has(f.id))}
              >
                {f.name}
                <span className="block text-sm leading-snug text-mute">
                  {f.unit}, {num(f.per.kcal)} kcal, {num(f.per.protein, 1)} g protein, {num(f.per.fibre, 1)} g fibre
                </span>
              </button>
              <PlusButton label={`Add one ${f.name}`} onClick={() => onQuick(f)} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Meals someone eats often, added in one tap, and a way to save the one on screen */
function SavedMeals({ meal, onAdd }: { meal: MealKey; onAdd: (items: MealItem[]) => void }) {
  const { store, date } = useApp();
  const { log, meals } = useData();
  const toast = useToast();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const current = (log[date]?.entries ?? []).filter((e) => e.meal === meal);
  const label = mealLabel(meal).toLowerCase();

  const save = () => {
    const title = name!.trim().slice(0, 60);
    if (!title) return setError('Give the meal a name.');
    const id = newId();
    const record: MealRecord = {
      name: title,
      createdAt: Date.now(),
      items: current
        .slice(0, 40)
        .map(({ name: n, unit, grams, qty, per, foodId }) => ({ name: n, unit, grams, qty, per, foodId })),
    };
    void store.put('meal', id, record);
    setName(null);
    toast(`${title} saved`, () => void store.remove('meal', id));
  };
  const remove = ({ id, ...record }: WithId<MealRecord>) => {
    void store.remove('meal', id);
    toast(`${record.name} deleted`, () => void store.put('meal', id, record));
  };

  if (!meals.length && current.length < 2) return null;
  return (
    <section>
      <h3 className="pt-4 pb-1.5 font-semibold text-mute">Your meals</h3>
      <ul>
        {meals.map((m) => {
          const total = sum(m.items);
          return (
            <li key={m.id} className="flex items-center gap-1 border-t border-line">
              <div className="min-h-14.5 min-w-0 flex-1 py-1.5 wrap-anywhere">
                {m.name}
                <span className="block text-sm leading-snug text-mute">
                  {m.items.length} {m.items.length === 1 ? 'food' : 'foods'}, {num(total.kcal)} kcal,{' '}
                  {num(total.protein)} g protein
                </span>
              </div>
              <IconButton icon="close" label={`Delete ${m.name}`} className="text-mute" onClick={() => remove(m)} />
              <PlusButton label={`Add ${m.name}`} onClick={() => onAdd(m.items)} />
            </li>
          );
        })}
      </ul>
      {current.length >= 2 &&
        (name === null ? (
          <Button tone="plain" onClick={() => setName('')}>
            Save today’s {label} as a meal
          </Button>
        ) : (
          <form
            className="mt-2 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Field
              label="Name this meal"
              value={name}
              onValue={setName}
              maxLength={60}
              placeholder="Usual breakfast"
              autoComplete="off"
              autoFocus
            />
            <ErrorText>{error}</ErrorText>
            <div className="flex gap-2">
              <Button type="submit">Save meal</Button>
              <Button tone="plain" onClick={() => setName(null)}>
                Cancel
              </Button>
            </div>
          </form>
        ))}
    </section>
  );
}

/* ---- One food, with an amount ---- */

function PickedFood({
  picked,
  meal,
  onMeal,
  onBack,
  onAdd,
}: {
  picked: Picked;
  meal: MealKey;
  onMeal: (m: MealKey) => void;
  onBack: () => void;
  onAdd: (food: Food, qty: number) => void;
}) {
  const { store, close } = useApp();
  const toast = useToast();
  const { food, own, scanned } = picked;
  const quantity = useQuantity(1, food.grams);

  const add = () => {
    if (!scanned) return onAdd(food, quantity.value);
    const id = newId();
    const record: FoodRecord = { ...scanned, createdAt: Date.now() };
    void store.put('food', id, record);
    onAdd({ ...food, id }, quantity.value);
  };
  const forget = () => {
    const { id, name, unit, grams, per } = food;
    void store.remove('food', id);
    onBack();
    toast(
      `${name} deleted. Days you logged it stay as they are.`,
      () => void store.put('food', id, { name, unit, grams, per, barcode: null, createdAt: Date.now() }),
    );
  };

  return (
    <Sheet
      title={food.name}
      onClose={close}
      footer={
        <>
          <Button className="flex-1" disabled={!quantity.ok} onClick={add}>
            Add to {mealLabel(meal).toLowerCase()}
          </Button>
          <Button tone="soft" onClick={onBack}>
            Back
          </Button>
        </>
      }
    >
      <QuantityPicker quantity={quantity} unit={food.unit} gramsPerUnit={food.grams} />
      <MealChips value={meal} onChange={onMeal} />
      <NutritionFacts per={food.per} qty={quantity.value} />
      {scanned && (
        <p className="mt-3 text-sm text-mute">
          From Open Food Facts, which volunteers fill in, so compare it with the packet. Many labels give total sugar
          only, and that is what counts as added sugar here. Adding it saves it to your foods.
        </p>
      )}
      {own && (
        <Button tone="plain" className="mt-2" onClick={forget}>
          Delete this food
        </Button>
      )}
    </Sheet>
  );
}

/* ---- Estimate from a photo or description ---- */

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function EstimateTab({ target, onAdd }: { target: string; onAdd: (items: MealItem[]) => void }) {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<PreparedPhoto | 'opening' | null>(null);
  const [items, setItems] = useState<MealItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const image = useRef<HTMLImageElement>(null);
  const [scan, setScan] = useState<{ reading: PhotoReading; over: boolean } | null>(null);
  const show = (element: HTMLElement | null) =>
    element?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
  // The answer comes in below the photo, which is often off the screen of a phone
  const answer = useRef<HTMLDivElement>(null);
  const [answers, setAnswers] = useState(0);
  useEffect(() => {
    if (answers) show(answer.current);
  }, [answers]);

  const addPhoto = async (picked: Blob) => {
    setError('');
    setItems(null);
    setPhoto('opening');
    try {
      setPhoto(await preparePhoto(picked));
    } catch (e) {
      setPhoto(null);
      setError((e as Error).message);
    }
  };
  const estimate = async () => {
    if (!text.trim() && !photo) return setError('Describe the meal or add a photo first.');
    setError('');
    setItems(null);
    setBusy(true);
    // Puts a phone's keyboard away, so that the scan can be seen
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
    if (image.current) {
      setScan({ reading: readPhoto(image.current), over: false });
      show(image.current);
    }
    const controller = (request.current = new AbortController());
    // Answers can take less than a second. The line still gets to the bottom once, or it would only flicker.
    const sweep = new Promise((done) => setTimeout(done, calm() ? 0 : image.current ? SWEEP + 150 : 700));
    try {
      const [found] = await Promise.all([
        post('/api/estimate', { text, photo: photo ?? undefined }, controller.signal).then(
          async (response) => ((await response.json()) as { items: MealItem[] }).items,
        ),
        sweep,
      ]);
      setItems(found);
      if (!found.length) setError('No food was found. Describe the meal in a few words and try again.');
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(messageOf(e));
    }
    setBusy(false);
    setScan((now) => (now && !calm() ? { ...now, over: true } : null));
    setAnswers((n) => n + 1);
  };
  const setQty = (index: number, qty: number) =>
    setItems(items!.map((item, i) => (i === index ? { ...item, qty } : item)).filter((item) => item.qty > 0));
  const total = sum(items ?? []);

  return (
    <div className="space-y-3">
      {photo === 'opening' ? (
        <p role="status" className="grid min-h-26 place-items-center text-mute">
          Opening the photo
        </p>
      ) : photo ? (
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview that never goes through the image optimizer */}
          <img
            ref={image}
            src={`data:${photo.type};base64,${photo.data}`}
            alt="Your meal"
            className="max-h-56 w-full rounded-2xl object-cover"
          />
          {scan && <ScanEffect {...scan} onGone={() => setScan(null)} />}
          {!busy && (
            <IconButton
              icon="close"
              label="Remove photo"
              className="absolute top-2 right-2 rounded-full bg-black/75 text-white"
              onClick={() => {
                setPhoto(null);
                setScan(null);
              }}
            />
          )}
        </div>
      ) : (
        <PhotoPicker onPhoto={(picked) => void addPhoto(picked)} />
      )}
      <div>
        <label htmlFor="estimate-text" className="mb-1.5 block text-sm font-medium">
          {photo ? 'Add details (optional)' : 'Or describe it'}
        </label>
        <div className="relative">
          <textarea
            id="estimate-text"
            className="field-input block min-h-24"
            maxLength={1500}
            readOnly={busy}
            placeholder={
              photo ? 'Pav bhaji with 3 pav, extra butter' : '2 roti, a katori of dal, some aloo gobi and curd'
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {busy && !photo && (
            <p
              aria-hidden="true"
              className="scan-words field-input absolute inset-0 overflow-hidden wrap-anywhere whitespace-pre-wrap"
            >
              <span>{text}</span>
            </p>
          )}
        </div>
      </div>
      <Button onClick={() => void estimate()} busy={busy} disabled={photo === 'opening'}>
        {busy ? 'Estimating' : 'Estimate'}
      </Button>
      <p role="status" className="sr-only">
        {busy && 'Estimating'}
      </p>
      <p className="text-sm text-mute">
        {photo
          ? 'From a photo alone, an AI is often a quarter off. Say what it is and how many, then check the amounts. '
          : 'An AI makes the estimate, so check the amounts before you add them. '}
        Thali does not keep what you send.{' '}
        <Link href="/privacy" className="underline underline-offset-2">
          Where it goes
        </Link>
      </p>
      <div ref={answer} className="scroll-mb-6 space-y-3">
        <ErrorText>{error}</ErrorText>
        <div aria-live="polite">
          {items && items.length > 0 && (
            <>
              <ul className="scan-found">
                {items.map((item, i) => (
                  <li
                    key={`${item.name}-${i}`}
                    style={{ '--i': i } as CSSProperties}
                    className="flex flex-wrap items-center gap-2 border-t border-line py-2"
                  >
                    <span className="min-w-0 flex-[1_1_180px] wrap-anywhere">
                      {item.name}
                      <span className="block text-sm leading-snug text-mute">
                        {item.unit}, {num(item.per.kcal)} kcal each
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <IconButton
                        icon="minus"
                        label={`Less ${item.name}`}
                        className="bg-soft"
                        onClick={() => setQty(i, +(item.qty - 0.5).toFixed(2))}
                      />
                      <b className="min-w-9 text-center font-semibold">{num(item.qty, 2)}</b>
                      <IconButton
                        icon="plus"
                        label={`More ${item.name}`}
                        className="bg-soft"
                        onClick={() => setQty(i, Math.min(50, +(item.qty + 0.5).toFixed(2)))}
                      />
                    </span>
                  </li>
                ))}
              </ul>
              <p className="my-3 font-semibold">
                {num(total.kcal)} kcal, {num(total.protein)} g protein, {num(total.fibre)} g fibre
              </p>
              <Button onClick={() => onAdd(items)}>Add to {target}</Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---- A food of your own, from its label ---- */

function NewFoodTab({ target, onSaved }: { target: string; onSaved: (food: Food) => void }) {
  const { store } = useApp();
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [grams, setGrams] = useState('');
  const [values, setValues] = useState<Partial<Record<NutrientKey, string>>>({});
  const [error, setError] = useState('');

  const save = () => {
    const per = zeroNutrients();
    for (const { key, label } of NUTRIENTS) {
      const n = values[key]?.trim() ? readNumber(values[key]!) : 0;
      if (!(n >= 0)) return setError(`Check the number for ${label.toLowerCase()}.`);
      per[key] = n;
    }
    if (!name.trim()) return setError('Give the food a name.');
    if (!per.kcal) return setError('Enter the calories in one serving.');
    if (per.kcal > 5000 || per.protein > 500 || per.carbs > 1000 || per.fat > 500)
      return setError('Those numbers look too high for one serving. Check them against the label.');
    const g = readNumber(grams);
    const id = newId();
    const record: FoodRecord = {
      name: name.trim().slice(0, 120),
      unit: unit.trim().slice(0, 40) || 'serving',
      grams: g > 0 && g <= 5000 ? g : 0,
      per,
      barcode: null,
      createdAt: Date.now(),
    };
    void store.put('food', id, record);
    onSaved(asFood({ id, ...record }));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="mb-3 text-sm text-mute">
        Copy these from the packet, for one serving. Only the name and calories are needed.
      </p>
      <div className="grid grid-cols-2 items-end gap-3.5">
        <Field
          className="col-span-2"
          label="Name"
          value={name}
          onValue={setName}
          maxLength={120}
          autoComplete="off"
          data-autofocus
        />
        <Field
          label="One serving is"
          value={unit}
          onValue={setUnit}
          maxLength={40}
          placeholder="bowl, piece, packet"
          autoComplete="off"
        />
        <NumberField label="Weight, g (optional)" value={grams} onValue={setGrams} />
        {NUTRIENTS.map(({ key, label, unit: u }) => (
          <NumberField
            key={key}
            label={`${label}, ${u}`}
            value={values[key] ?? ''}
            onValue={(v) => setValues({ ...values, [key]: v })}
            placeholder={key === 'kcal' ? '' : '0'}
          />
        ))}
      </div>
      <div className="mt-3 space-y-3">
        <ErrorText>{error}</ErrorText>
        <Button type="submit" className="w-full">
          Save and add to {target}
        </Button>
      </div>
    </form>
  );
}
