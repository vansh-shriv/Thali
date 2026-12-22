import { isRealDate, toDate } from './dates';
import { isMeal, times } from './format';
import { burntOn, eatenOn, zeroNutrients } from './nutrition';
import { MEALS, mealLabel, NUTRIENTS, type Activity, type DayRecord, type Entry, type Log } from './types';

/**
 * The spreadsheet format. It is the same one the first version of Thali (the Claude artifact) writes from
 * "Download my data", so a file from there can be brought in here, and a file from here opens in Excel or Sheets.
 */
const HEADER = [
  'Date',
  'Type',
  'Meal',
  'Name',
  'Amount',
  ...NUTRIENTS.map((n) => (n.key === 'kcal' ? n.label : `${n.label} ${n.unit}`)),
  'Minutes',
  'Burnt kcal',
  'Weight kg',
  'Waist cm',
  'Water L',
  'Steps',
  'Sleep h',
];
const GLASS_LITRES = 0.25;

/** Quotes a cell. A leading = + - @ is defused so that a spreadsheet cannot run it as a formula. */
const cell = (value: string | number | null | undefined) =>
  typeof value === 'number' ? String(value) : `"${(value ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
const round = (n: number) => +n.toFixed(2);

export function toCsv(log: Log): string {
  const rows = [HEADER.map(cell).join(',')];
  const blanks = NUTRIENTS.map(() => '');
  for (const date of Object.keys(log).sort()) {
    const day = log[date];
    const totals = eatenOn(day);
    rows.push(
      [
        date,
        'Day',
        '',
        '',
        '',
        ...NUTRIENTS.map((n) => round(totals[n.key])),
        '',
        Math.round(burntOn(day)),
        day.weight ?? '',
        day.waist ?? '',
        day.water === null ? '' : round(day.water * GLASS_LITRES),
        day.steps ?? '',
        day.sleep ?? '',
      ]
        .map((v) => (v === '' ? '' : typeof v === 'number' ? String(v) : v))
        .join(','),
    );
    for (const e of day.entries)
      rows.push(
        [
          date,
          'Food',
          mealLabel(e.meal),
          cell(e.name),
          cell(times(e.qty, e.unit)),
          ...NUTRIENTS.map((n) => round(e.per[n.key] * e.qty)),
        ].join(','),
      );
    for (const a of day.activities)
      rows.push([date, 'Activity', '', cell(a.name), '', ...blanks, a.minutes, a.kcal].join(','));
  }
  // The byte order mark makes Excel read the file as UTF-8
  return '\ufeff' + rows.join('\r\n') + '\r\n';
}

/** Splits CSV text into rows, following RFC 4180 quoting */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  const src = text.replace(/^\ufeff/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') [value, i] = [value + '"', i + 1];
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') [row, value] = [[...row, value], ''];
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      rows.push([...row, value]);
      [row, value] = [[], ''];
    } else value += c;
  }
  if (value || row.length) rows.push([...row, value]);
  return rows.filter((r) => r.some((v) => v !== ''));
}

/** Short stable id from text, so importing the same file twice does not add everything twice */
function stableId(text: string) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 0x5bd1e995) >>> 0;
  }
  return `csv-${a.toString(36).padStart(7, '0')}${b.toString(36).padStart(7, '0')}`;
}

export type ImportedCsv = {
  days: { date: string; record: Partial<DayRecord> }[];
  entries: Entry[];
  activities: Activity[];
  skipped: number;
};

export function readCsv(text: string): ImportedCsv {
  const [head, ...rows] = parseCsv(text);
  const col = Object.fromEntries((head ?? []).map((h, i) => [h.trim().toLowerCase(), i]));
  if (!['date', 'type', 'name', 'calories'].every((h) => h in col))
    throw new Error('This does not look like a Thali file.');

  const out: ImportedCsv = { days: [], entries: [], activities: [], skipped: 0 };
  const seen = new Map<string, number>();
  rows.forEach((r, index) => {
    const get = (name: string) => (r[col[name.toLowerCase()]] ?? '').trim();
    const number = (name: string) => {
      const v = get(name);
      const n = Number(v);
      return v === '' || !Number.isFinite(n) || n < 0 ? null : n;
    };
    const text = (name: string, max: number) =>
      get(name)
        .replace(/^'(?=[=+\-@])/, '')
        .slice(0, max);
    const date = get('date');
    const type = get('type').toLowerCase();
    if (!isRealDate(date)) return void out.skipped++;

    const content = r.join('\u0001');
    const copy = seen.get(content) ?? 0;
    seen.set(content, copy + 1);
    const id = stableId(`${content}\u0001${copy}`);
    const loggedAt = toDate(date).getTime() + index;

    if (type === 'day') {
      const record: Partial<DayRecord> = {};
      const weight = number('Weight kg');
      const waist = number('Waist cm');
      const water = number('Water L');
      const steps = number('Steps');
      const sleep = number('Sleep h');
      if (weight) record.weight = weight;
      if (waist) record.waist = waist;
      if (water) record.water = Math.round(water / GLASS_LITRES);
      if (steps) record.steps = Math.round(steps);
      if (sleep) record.sleep = sleep;
      if (Object.keys(record).length) out.days.push({ date, record });
    } else if (type === 'food') {
      const meal = MEALS.find((m) => m.label.toLowerCase() === get('meal').toLowerCase())?.key;
      const name = text('name', 120);
      if (!isMeal(meal) || !name) return void out.skipped++;
      const m = /^([\d.,]+) × (.+)$/.exec(text('amount', 80));
      const parsed = m ? Number(m[1].replace(/,/g, '')) : NaN;
      const qty = parsed > 0 && parsed <= 100 ? parsed : 1;
      const unit = (qty === parsed ? m![2] : text('amount', 40)).slice(0, 40) || 'serving';
      const per = zeroNutrients();
      for (const n of NUTRIENTS)
        per[n.key] = +((number(n.key === 'kcal' ? n.label : `${n.label} ${n.unit}`) ?? 0) / qty).toFixed(3);
      out.entries.push({ id, date, meal, name, unit, grams: 0, qty, per, foodId: null, loggedAt });
    } else if (type === 'activity') {
      const name = text('name', 80);
      const kcal = number('Burnt kcal');
      if (!name || kcal === null) return void out.skipped++;
      const routine = /^Full-body workout ([AB])$/.exec(name)?.[1] as 'A' | 'B' | undefined;
      out.activities.push({
        id,
        date,
        name,
        minutes: number('Minutes') ?? 0,
        kcal: Math.round(kcal),
        strength: Boolean(routine) || name === 'Strength training',
        routine: routine ?? null,
        lifts: null,
        loggedAt,
      });
    } else out.skipped++;
  });
  return out;
}
