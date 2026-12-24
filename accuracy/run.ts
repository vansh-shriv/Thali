import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { estimateMeal } from '../src/server/ai';
import { PHOTOS, TEXTS } from './meals';

const say = (...a: unknown[]) => console.log('>>', ...a);
type Body = Record<string, unknown>;
let tweak: (body: Body) => void = () => {};
let last: Record<string, unknown> = {};
const real = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(String(init!.body)) as Body;
  tweak(body);
  const started = Date.now();
  const response = await real(url, { ...init, body: JSON.stringify(body) });
  const head = (n: string) => response.headers.get(n);
  last = { status: response.status, ms: Date.now() - started, left: `${head('x-ratelimit-remaining-tokens')}/min ${head('x-ratelimit-remaining-requests')}/day`, reset: head('x-ratelimit-reset-tokens'), wait: head('retry-after') };
  if (!body.stream) {
    const j = (await response.clone().json()) as { usage?: { prompt_tokens: number; completion_tokens: number }; error?: { message: string; code?: string; failed_generation?: string } };
    last.ms = Date.now() - started;
    last.tokens = j.usage && `${j.usage.prompt_tokens}+${j.usage.completion_tokens}`;
    last.cached = (j.usage as never as { prompt_tokens_details?: { cached_tokens?: number } })?.prompt_tokens_details?.cached_tokens;
    if (j.error) say('API error', response.status, j.error.code, j.error.message.replace(/org_\w+/g, 'org').slice(0, 400), (j.error.failed_generation ?? '').slice(0, 300));
  }
  return response;
};
const photo = (n: string) => ({ type: 'image/jpeg' as const, data: readFileSync(`accuracy/photos/${n}.jpg`).toString('base64') });
type Items = Awaited<ReturnType<typeof estimateMeal>>;
const total = (items: Items, k: 'kcal' | 'protein') => Math.round(items.reduce((s, i) => s + i.qty * i.per[k], 0));
const list = (items: Items) => items.map((i) => `${i.name} [${i.qty} ${i.unit}, ${i.grams} g, ${i.per.kcal} kcal]`).join('; ');
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const pct = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n * 100)}%`;

/** Waits until the minute's allowance has room for another request of about `need` tokens */
const room = async (need: number) => sleep(Math.max(0, ((need - (Number(String(last.left).split('/')[0]) || 0)) / 133) * 1000) + 1200);
async function photos(label: string, names: string[], need: number) {
  let found = 0, wanted = 0, inside = 0, done = 0;
  const errors: number[] = [];
  for (const [n, must, low, expected, high, protein] of PHOTOS) {
    if (!names.includes(n)) continue;
    const items = await estimateMeal({ text: '', photo: photo(n) }).catch((e) => (say(label, n, 'FAILED', e.message), null));
    if (items) {
      const names_ = items.map((i) => i.name).join(' | '), hits = must.filter((m) => m.test(names_)).length, kcal = total(items, 'kcal');
      found += hits; wanted += must.length; inside += +(kcal >= low && kcal <= high); done++; errors.push(kcal / expected - 1);
      say(`${label} ${n}: ${kcal} kcal (expected ${expected}, ${low}-${high}) ${pct(kcal / expected - 1)} ${kcal >= low && kcal <= high ? 'OK' : 'OUT'}, protein ${total(items, 'protein')} (${protein}), found ${hits}/${must.length} :: ${list(items)} ::`, JSON.stringify(last));
    }
    await room(need);
  }
  say(`${label} SUMMARY photos ${done}, foods found ${found}/${wanted}, inside range ${inside}/${done}, median error ${pct(median(errors.map(Math.abs)))}, mean lean ${pct(errors.reduce((a, b) => a + b, 0) / errors.length)}`);
}
async function texts(label: string, gap: number) {
  const k: number[] = [], p: number[] = [];
  for (const [text, kcal, protein] of TEXTS) {
    const items = await estimateMeal({ text }).catch((e) => (say(label, text, 'FAILED', e.message), null));
    if (items) {
      k.push(total(items, 'kcal') / kcal - 1); p.push(total(items, 'protein') / protein - 1);
      say(`${label} "${text}": ${total(items, 'kcal')} kcal (${kcal}) ${pct(k.at(-1)!)}, protein ${total(items, 'protein')} (${protein}) ${pct(p.at(-1)!)} :: ${list(items)} ::`, JSON.stringify(last));
    }
    await sleep(gap);
  }
  const abs = k.map(Math.abs);
  say(`${label} SUMMARY texts ${k.length}, within 20%: ${abs.filter((e) => e <= 0.2).length}, median error ${pct(median(abs))}, worst ${pct(Math.max(...abs))}, mean lean ${pct(k.reduce((a, b) => a + b, 0) / k.length)}, protein median error ${pct(median(p.map(Math.abs)))}`);
}

async function main() {
  say('key present:', Boolean(process.env.GROQ_API_KEY), 'claude:', Boolean(process.env.ANTHROPIC_API_KEY));
  if (!process.env.GROQ_API_KEY) return;
  const phase = process.env.PHASE ?? 'tune';
  if (phase === 'tune') {
    await texts('T2', 20_000);
    const tuning = ['dosa', 'idli13', 'poha', 'rajma', 'chole', 'paratha', 'roti-dal', 'north'];
    await photos('B', tuning, 4500);
    tweak = (body) => body.model === 'qwen/qwen3.8-27b' && (body.reasoning_effort = 'low');
    await photos('C-low', ['poha', 'rajma', 'chole', 'paratha', 'north'], 5500);
  } else {
    await photos('HELD', ['pavbhaji', 'samosa', 'khichdi', 'dhokla', 'gulab', 'dalchawal', 'idli1', 'vadapav'], 4500);
  }
}
main().catch((e) => say('CRASH', e)).finally(() => say('ALL DONE'));
