import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOOD, FOODS } from '@/core/foods';
import { recordSchemas } from '@/core/records';
import { askCoach, coachRequest, estimateMeal, spendAi } from '@/server/ai';
import type { Db } from '@/server/db';
import { env } from '@/server/env';
import { wholeBreads } from '@/server/groq';
import { READ_MEAL, toMealItems } from '@/server/meal-reader';
import { aiUsage } from '@/server/schema';
import { addUser, testDb } from '../helpers/db';

const guess = {
  name: 'Bhatura',
  unit: 'piece',
  grams: 90,
  qty: 2,
  kcal: 290,
  protein_g: 6,
  carbs_g: 38,
  fat_g: 12.5,
  fibre_g: 1.4,
  added_sugar_g: 0,
  saturated_fat_g: 2,
  sodium_mg: 260,
  iron_mg: 1.6,
  calcium_mg: 30,
  vitamin_b12_mcg: 0,
};

describe('what the model read', () => {
  const read = (listed: { name: string; qty: number }[], other: (typeof guess)[] = []) =>
    toMealItems({ listed, other });

  it('takes the values of a known food from Thali’s own list', () => {
    expect(read([{ name: 'Idli', qty: 3 }])).toEqual([
      { name: 'Idli', unit: 'idli', grams: 50, qty: 3, per: FOOD.idli.per, foodId: 'idli' },
    ]);
  });

  it('counts single pieces of foods that Thali keeps in pairs or handfuls', () => {
    expect(READ_MEAL).toMatch(/\(piece, 50 g\)[^\n]*Dhokla/);
    expect(read([{ name: 'Dhokla', qty: 5 }])).toMatchObject([{ unit: '2 pieces', qty: 2.5 }]);
    expect(READ_MEAL).toContain('Almonds [1.2 g]');
    expect(read([{ name: 'Almonds', qty: 5 }])).toMatchObject([{ unit: '10 almonds', qty: 0.5 }]);
    expect(read([{ name: 'Paneer', qty: 2 }])).toMatchObject([{ unit: '50 g', qty: 2 }]);
  });

  it('offers every food once, and finds each by the name it was offered under', () => {
    for (const food of FOODS) {
      const offered = READ_MEAL.split(/[;\n]|(?<=\)) /).filter(
        (part) => part.replace(/ \[.*\]/, '').trim() === food.name,
      );
      expect(offered, food.name).toHaveLength(1);
      expect(read([{ name: offered[0], qty: 1 }])[0]).toMatchObject({ foodId: food.id });
    }
  });

  it('forgives a shortened name, and drops one that means nothing', () => {
    expect(read([{ name: 'roti', qty: 2 }])).toMatchObject([{ foodId: 'roti', qty: 2 }]);
    expect(read([{ name: 'Samosa (large)', qty: 1 }])).toMatchObject([{ foodId: 'samosa' }]);
    expect(read([{ name: 'rolled dosa', qty: 1 }])).toMatchObject([{ foodId: 'dosa' }]);
    expect(read([{ name: 'thick moong dal', qty: 1 }])).toMatchObject([{ name: expect.stringMatching(/moong/i) }]);
    expect(
      read([
        { name: 'Moon rock', qty: 1 },
        { name: ' ', qty: 1 },
      ]),
    ).toEqual([]);
  });

  it('notices when grams were given instead of a count', () => {
    expect(
      read(
        [
          { name: 'Pav bhaji', qty: 300 },
          { name: 'Rice, cooked', qty: 200 },
          { name: 'Dhokla', qty: 100 },
          { name: 'Almonds', qty: 25 },
          { name: 'Idli', qty: 12 },
        ],
        [{ ...guess, unit: 'plate', grams: 250, kcal: 400, qty: 250 }],
      ).map((item) => item.qty),
    ).toEqual([1, 1.33, 1, 2.5, 12, 1]);
  });

  it('turns any answer into food the database accepts', () => {
    const wild = {
      ...guess,
      name: ' ' + 'n'.repeat(500),
      unit: ' ',
      grams: 1e9,
      qty: -1,
      kcal: 1e9,
      protein_g: NaN,
      carbs_g: Infinity,
      fat_g: 1e9,
      fibre_g: 1e9,
      added_sugar_g: 1e9,
      saturated_fat_g: 1e9,
      sodium_mg: 1e9,
      iron_mg: 1e9,
      calcium_mg: 1e9,
      vitamin_b12_mcg: 1e9,
    };
    const items = read(
      [
        { name: 'Idli', qty: 1e9 },
        { name: 'Naan', qty: NaN },
      ],
      [wild, { ...guess, name: '  ' }, ...Array(40).fill(guess)],
    );
    expect(items).toHaveLength(20);
    expect(items[0]).toMatchObject({ foodId: 'idli', qty: 50 });
    expect(items[1]).toMatchObject({ foodId: 'naan', qty: 1 });
    expect(items[2]).toMatchObject({ unit: 'serving', qty: 1, per: { protein: 0, carbs: 0 } });
    expect(items[3]).toMatchObject({ name: 'Bhatura', qty: 2, foodId: null, per: { kcal: 290, satFat: 2 } });
    for (const item of items) {
      const entry = { ...item, date: '2026-12-23', meal: 'lunch', loggedAt: 1 };
      expect(recordSchemas.entry.safeParse(entry).error).toBeUndefined();
    }
  });
});

describe('daily allowance', () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(async () => ({ db, close } = await testDb()));
  afterAll(() => close());
  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.stubEnv('ANTHROPIC_API_KEY', 'test');
    await db.delete(aiUsage);
  });
  const outcomes = async (users: string[]) =>
    (await Promise.allSettled(users.map((u) => spendAi(db, u)))).map((r) => r.status === 'fulfilled');

  it('stops one person at their limit, even with requests at the same moment', async () => {
    vi.stubEnv('AI_DAILY_LIMIT', '3');
    const [a, b] = [await addUser(db), await addUser(db)];
    expect((await outcomes(Array(8).fill(a))).filter(Boolean)).toHaveLength(3);
    await expect(spendAi(db, a)).rejects.toMatchObject({ status: 429, message: expect.stringContaining('today’s 3') });
    await expect(spendAi(db, b)).resolves.toBeUndefined();
  });

  it('stops everyone at the total, so extra accounts do not help', async () => {
    vi.stubEnv('AI_DAILY_TOTAL', '4');
    for (let i = 0; i < 4; i++) await spendAi(db, await addUser(db));
    await expect(spendAi(db, await addUser(db))).rejects.toMatchObject({ status: 429, code: 'ai_limit' });
  });

  it('starts again the next day', async () => {
    vi.stubEnv('AI_DAILY_LIMIT', '1');
    const user = await addUser(db);
    await db.insert(aiUsage).values({ userId: user, day: '2026-01-01', used: 1 });
    await expect(spendAi(db, user)).resolves.toBeUndefined();
  });

  it('is off without a key', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('GROQ_API_KEY', '');
    await expect(spendAi(db, await addUser(db))).rejects.toMatchObject({ status: 503, code: 'ai_off' });
  });
});

const photo = { type: 'image/jpeg' as const, data: 'AAAA' };
const recording = { type: 'audio/webm' as const, data: Buffer.from('sound').toString('base64') };
/** Plays the service: answers in order, and keeps what was asked */
function play(...answers: (Response | Error)[]) {
  const asked: { url: string; key: string | null; body: Record<string, never>; form: FormData }[] = [];
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    const headers = new Headers(init.headers);
    asked.push({
      url: String(url),
      key: headers.get('authorization') ?? headers.get('x-api-key'),
      ...(init.body instanceof FormData
        ? { body: {}, form: init.body }
        : { body: JSON.parse(String(init.body)), form: new FormData() }),
    });
    const answer = answers.shift() ?? new Error('nothing left to say');
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return asked;
}
const says = (content: unknown) =>
  Response.json({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] });
const refuses = (status: number, message: string, headers = {}, code = 'test') =>
  Response.json({ error: { message, type: 'test', code } }, { status, headers });
const lines = (...parts: string[]) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
        controller.close();
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } },
  );
const never = new AbortController().signal;
const question = (content: string) => ({ messages: [{ role: 'user' as const, content }] });
/** Asks the coach and waits for the whole answer */
async function talk(asked: Parameters<typeof askCoach>[1], system = '') {
  const { answer, ...rest } = await askCoach(system, asked, never);
  return { ...rest, answer: await new Response(answer).text() };
}

describe('which service answers', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('uses the one with a key, and Claude if both have one', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('GROQ_API_KEY', '');
    expect(env.ai).toBeNull();
    vi.stubEnv('GROQ_API_KEY', 'g');
    expect(env.ai).toMatchObject({ service: 'groq', key: 'g', photoModel: 'qwen/qwen3.8-27b', dailyLimit: 20 });
    vi.stubEnv('ANTHROPIC_API_KEY', 'c');
    expect(env.ai).toMatchObject({ service: 'claude', key: 'c', photoModel: 'claude-haiku-5-5', dailyLimit: 40 });
  });
});

describe('Groq', () => {
  let log: string[];
  beforeEach(() => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('GROQ_API_KEY', 'test-key');
    log = [];
    vi.spyOn(console, 'error').mockImplementation((...words) => void log.push(words.join(' ')));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  const good = () => says(JSON.stringify({ listed: [{ name: 'Roti, plain', qty: 2 }], other: [] }));

  it('has one model look at the photo, and the other match what it saw to the food list', async () => {
    const asked = play(says('2 - flat dry discs - roti - palm-sized'), good());
    expect(await estimateMeal({ text: 'with ghee', photo })).toMatchObject([{ foodId: 'roti', qty: 2 }]);
    const [look, match] = asked;
    expect(look).toMatchObject({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      key: 'Bearer test-key',
      body: {
        model: 'qwen/qwen3.8-27b',
        messages: [
          { role: 'system' },
          { content: [{ type: 'text' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } }] },
        ],
      },
    });
    expect(match.body).toMatchObject({
      model: 'openai/gpt-oss-120b',
      messages: [{ content: READ_MEAL }, { role: 'user' }],
      response_format: { type: 'json_schema' },
    });
    const words = (match.body as unknown as { messages: { content: string }[] }).messages[1].content;
    expect(words).toContain('What I ate: with ghee');
    expect(words).toContain('2 - flat dry discs - roti');
  });

  it('counts the four pieces of a cut paratha as one', () => {
    // What the photo model said about a real photo, asked in two ways
    expect(
      wholeBreads(
        '4 triangular pieces - golden-brown flatbread with dark charred spots, orange filling visible at the torn edges - stuffed paratha - each piece is about 10 cm wide\n1 small black bowl - yogurt raita',
      ),
    ).toMatch(/^1 whole, cut into 4 triangular pieces - .*\n1 small black bowl - yogurt raita$/);
    expect(
      wholeBreads('1. 8 pieces - triangular flatbreads with orange filling - stuffed parathas (likely aloo or paneer)'),
    ).toBe(
      '1. 2 whole, cut into 8 pieces - triangular flatbreads with orange filling - stuffed parathas (likely aloo or paneer)',
    );
    for (const line of [
      '4 pieces - triangular, golden-brown fried pastries with potato filling - samosas',
      '4 pieces - thin flatbread folded into triangles - roti',
      '1 triangular flatbread with a green filling - stuffed paratha',
      '1 stuffed paratha cut into 4 triangles',
    ])
      expect(wholeBreads(line)).toBe(line);
  });

  it('needs only the second model for a described meal', async () => {
    const asked = play(good());
    await estimateMeal({ text: '2 roti' });
    expect(asked).toHaveLength(1);
    expect(asked[0].body).toMatchObject({
      model: 'openai/gpt-oss-120b',
      messages: [{}, { content: 'What I ate: 2 roti' }],
    });
  });

  it('queues while the minute is full, and says how long a full allowance takes', async () => {
    const full = () => refuses(429, 'tokens per minute', { 'retry-after': '1' });
    const asked = play(full(), full(), good());
    expect(await estimateMeal({ text: '2 roti' })).toHaveLength(1);
    expect(asked).toHaveLength(3);
    const spent = (seconds: string) => refuses(429, 'tokens per day', { 'retry-after': seconds });
    play(spent('3000'), spent('700'));
    await expect(estimateMeal({ text: '2 roti' })).rejects.toMatchObject({
      status: 429,
      message: expect.stringContaining('in about 12 minutes, or search for the food'),
    });
    play(spent('3000'), spent('20000'));
    await expect(talk(question('Hi'))).rejects.toMatchObject({
      message: 'The coach has answered all it can for now. Try again in about 6 hours.',
    });
    play(spent('40'), spent('40'));
    await expect(estimateMeal({ text: '2 roti' })).rejects.toMatchObject({ status: 503, code: 'ai_busy' });
    // A service that is down without saying for how long gets one more try
    const down = play(...Array.from({ length: 5 }, () => refuses(503, 'Service Unavailable')));
    await expect(estimateMeal({ text: '2 roti' })).rejects.toMatchObject({ status: 503, code: 'ai_busy' });
    expect(down).toHaveLength(4);
  });

  it('turns to a spare model when the day of the usual one is over', async () => {
    const spent = () => refuses(429, 'tokens per day', { 'retry-after': '3000' });
    const asked = play(spent(), good());
    expect(await estimateMeal({ text: '2 roti' })).toHaveLength(1);
    const coached = play(spent(), lines('data: {"choices":[{"delta":{"content":"Curd"}}]}\n\n'));
    expect(await talk(question('Hi'))).toEqual({ answer: 'Curd' });
    for (const { body } of [asked[1], coached[1]]) expect(body).toMatchObject({ model: 'openai/gpt-oss-20b' });
  });

  it('says that typing still works when only photos are used up or broken', async () => {
    const asked = play(refuses(429, 'tokens per day', { 'retry-after': '700' }));
    await expect(estimateMeal({ text: 'with ghee', photo })).rejects.toMatchObject({
      status: 429,
      message: 'Photos are used up for now. Remove the photo and describe the meal, or try again in about 12 minutes.',
    });
    expect(asked).toHaveLength(1);
    play(refuses(404, 'The model `qwen/qwen3.8-27b` does not exist'));
    await expect(estimateMeal({ text: '', photo })).rejects.toMatchObject({
      status: 503,
      message: 'Photos cannot be read right now. Remove the photo and describe the meal instead.',
    });
  });

  it('asks again after a garbled answer, once', async () => {
    play(says('{"listed": [{"name"'), good());
    expect(await estimateMeal({ text: '2 roti' })).toHaveLength(1);
    const asked = play(refuses(400, 'Generated JSON does not match'), says(null), good());
    await expect(estimateMeal({ text: 'secret dinner' })).rejects.toMatchObject({ status: 422 });
    expect(asked).toHaveLength(2);
    // The model that looks gets a second try of its own
    play(says(''), says('2 roti'), good());
    expect(await estimateMeal({ text: '', photo })).toHaveLength(1);
    expect(log.join()).not.toContain('secret dinner');
  });

  it('names the setting to change when the model or the key is refused', async () => {
    const asked = play(refuses(404, 'The model `qwen/qwen3.8-27b` does not exist'));
    await expect(estimateMeal({ text: '', photo })).rejects.toMatchObject({ status: 503, code: 'ai_down' });
    play(refuses(401, 'Invalid API Key'));
    await expect(estimateMeal({ text: '2 roti' })).rejects.toMatchObject({ code: 'ai_down' });
    expect(asked).toHaveLength(1);
    expect(log[0]).toContain('AI_PHOTO_MODEL');
    expect(log[1]).toContain('GROQ_API_KEY');
    expect(log.join()).not.toContain('test-key');
  });

  it('streams the coach, wherever the pieces are cut', async () => {
    const say = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
    const whole = say('') + say('Have dal ') + say('and curd. ₹') + 'data: [DONE]\n\n';
    const asked = play(lines(whole.slice(0, 70), whole.slice(70, 131), whole.slice(131)));
    expect(await talk(question('Dinner?'), 'Be kind')).toEqual({ answer: 'Have dal and curd. ₹' });
    expect(asked[0].body).toMatchObject({ model: 'openai/gpt-oss-120b', stream: true, include_reasoning: false });
    play(lines('data: [DONE]\n\n'));
    await expect(talk(question('Hi'))).rejects.toMatchObject({ status: 422 });
    play(lines('event: error\ndata: {"error":{"message":"overloaded"}}\n\n'));
    await expect(talk(question('Hi'))).rejects.toMatchObject({
      message: 'The coach is not available right now. Try again later.',
    });
  });

  const answers = (words: string) => lines(`data: ${JSON.stringify({ choices: [{ delta: { content: words } }] })}\n\n`);
  const hears = (text: string, no_speech_prob = 0.01) =>
    Response.json({ task: 'transcribe', text, segments: [{ id: 0, text, avg_logprob: -0.1, no_speech_prob }] });
  const spoken = { messages: [{ role: 'user' as const, content: '' }], voice: recording };
  const last = (asked: ReturnType<typeof play>) =>
    (asked.at(-1)!.body as unknown as { messages: { content: string }[] }).messages.at(-1)!.content;

  it('turns a spoken question into words before the coach gets it', async () => {
    const asked = play(hears(' Raat ko kya khaun?'), answers('Dal and two roti.'));
    expect(await talk(spoken)).toEqual({ heard: 'Raat ko kya khaun?', answer: 'Dal and two roti.' });
    expect(asked[0]).toMatchObject({
      url: 'https://api.groq.com/openai/v1/audio/transcriptions',
      key: 'Bearer test-key',
    });
    const file = asked[0].form.get('file') as File;
    expect([file.name, file.type, await file.text()]).toEqual(['question.webm', 'audio/webm', 'sound']);
    expect(asked[0].form.get('model')).toBe('whisper-large-v3');
    expect(asked[0].form.get('response_format')).toBe('verbose_json');
    expect(last(asked)).toBe('Raat ko kya khaun?');
  });

  it('says so when nobody spoke, rather than answer what Whisper made up', async () => {
    const unheard = { status: 422, message: expect.stringContaining('Nothing was heard.') };
    for (const nothing of [
      hears(' Thank you.'),
      hears(' Soya chunks, dahi.', 0.93),
      hears(''),
      refuses(400, 'bad file'),
    ]) {
      const asked = play(nothing);
      await expect(talk(spoken)).rejects.toMatchObject(unheard);
      expect(asked).toHaveLength(1);
    }
  });

  it('makes do with a transcript that has no details', async () => {
    for (const details of [{}, { segments: null }, { segments: [] }, { segments: [{ text: 'odd' }] }]) {
      play(Response.json({ text: ' Dinner?', ...details }), answers('Dal.'));
      expect(await talk(spoken)).toMatchObject({ heard: 'Dinner?' });
    }
    play(new Response('<html>'));
    await expect(talk(spoken)).rejects.toMatchObject({ status: 503, code: 'ai_down' });
  });

  it('listens with a spare model, and says that typing still works', async () => {
    const spent = () => refuses(429, 'audio seconds per day', { 'retry-after': '1200' });
    const asked = play(spent(), hears('Dinner?'), answers('Dal.'));
    expect(await talk(spoken)).toMatchObject({ heard: 'Dinner?' });
    expect(asked[1].form.get('model')).toBe('whisper-large-v3-turbo');
    play(spent(), spent());
    await expect(talk(spoken)).rejects.toMatchObject({
      status: 429,
      message: 'Spoken questions are used up for now. Type your question, or try again in about 20 minutes.',
    });
    play(new TypeError('fetch failed'));
    await expect(talk(spoken)).rejects.toMatchObject({
      message: 'The coach cannot listen right now. Type your question instead.',
    });
  });

  it('shows the coach a photo in words, now and in later questions', async () => {
    const seen = 'Menu: masala dosa 90, idli 50';
    const asked = play(says(seen), answers('The idli.'));
    expect(await talk({ ...question('Which one?'), photo })).toEqual({ seen, answer: 'The idli.' });
    const [look] = asked as unknown as { body: { model: string; messages: { content: unknown }[] } }[];
    expect(look.body.model).toBe('qwen/qwen3.8-27b');
    expect(look.body.messages[0].content).toContain('say nothing about the body, weight or looks');
    expect(look.body.messages[1].content).toMatchObject([{ text: 'The question: Which one?' }, { type: 'image_url' }]);
    expect(last(asked)).toBe(`Which one?\n\n[The photo that I sent with this shows:\n${seen}]`);

    const later = play(answers('Two.'));
    await talk({
      messages: [
        { role: 'user', content: '', seen },
        { role: 'assistant', content: 'Have the idli.' },
        { role: 'user', content: 'How many?' },
      ],
    });
    const { messages } = later[0].body as unknown as { messages: { content: string }[] };
    expect(messages[1].content).toMatch(/^Here is a photo\. .*\n\n\[The photo that I sent with this shows:\nMenu:/);
    expect(messages[3].content).toBe('How many?');
  });

  it('takes a photo and a spoken question together', async () => {
    const asked = play(hears('Can I eat this?'), says('A plate of samosa, 2 pieces'), answers('One.'));
    expect(await talk({ ...spoken, photo })).toEqual({
      heard: 'Can I eat this?',
      seen: 'A plate of samosa, 2 pieces',
      answer: 'One.',
    });
    expect(asked).toHaveLength(3);
    play(hears('Can I eat this?'), refuses(429, 'tokens per day', { 'retry-after': '700' }));
    await expect(talk({ ...spoken, photo })).rejects.toMatchObject({
      message: 'Photos are used up for now. Ask without one, or try again in about 12 minutes.',
    });
  });
});

describe('what may be asked', () => {
  const ok = (body: object) => coachRequest.safeParse(body).success;
  const user = (content: string, seen?: string) => ({ role: 'user', content, seen });
  const coach = { role: 'assistant', content: 'Have dal.' };
  it('needs words, a photo or a recording, and earlier questions in words', () => {
    expect(ok({ messages: [user('Hi')] })).toBe(true);
    expect(ok({ messages: [user('')], photo })).toBe(true);
    expect(ok({ messages: [user('')], voice: recording })).toBe(true);
    expect(ok({ messages: [user('', 'A plate of dal'), coach, user('And now?')] })).toBe(true);
    expect(ok({ messages: [user(' ')] })).toBe(false);
    expect(ok({ messages: [user(''), coach, user('And now?')] })).toBe(false);
    expect(ok({ messages: [coach, user('Hi')] })).toBe(false);
    expect(ok({ messages: [user('Hi'), coach] })).toBe(false);
    expect(ok({ messages: [user('')], voice: { type: 'text/html', data: 'AAAA' } })).toBe(false);
    expect(ok({ messages: [user('')], voice: { type: 'audio/webm', data: '<b>' } })).toBe(false);
  });
});

describe('Claude', () => {
  beforeEach(() => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  const message = (content: object[], stop_reason = 'end_turn') => ({
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content,
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  });

  it('reads a photo, and says so when it will not', async () => {
    const text = JSON.stringify({ listed: [{ name: 'Roti, plain', qty: 2 }], other: [] });
    const asked = play(Response.json(message([{ type: 'text', text }])), Response.json(message([], 'refusal')));
    expect(await estimateMeal({ text: '', photo })).toMatchObject([{ name: 'Roti, plain', qty: 2 }]);
    expect(asked[0]).toMatchObject({
      key: expect.stringContaining('test-key'),
      body: {
        model: 'claude-haiku-5-5',
        messages: [
          { content: [{ type: 'image', source: { data: 'AAAA' } }, { text: 'Estimate the meal in this photo.' }] },
        ],
      },
    });
    await expect(estimateMeal({ text: '', photo })).rejects.toMatchObject({ status: 422, code: 'ai_unreadable' });
  });

  it('looks at a photo for the coach, and leaves listening to Groq', async () => {
    const asked = play(Response.json(message([{ type: 'text', text: 'Two idli' }])), refuses(500, 'stop here'));
    await expect(talk({ ...question('How many?'), photo })).rejects.toMatchObject({ code: 'ai_down' });
    expect(asked[0].body).toMatchObject({
      messages: [{ content: [{ type: 'image', source: { data: 'AAAA' } }, { text: 'The question: How many?' }] }],
    });
    vi.stubEnv('GROQ_API_KEY', '');
    expect(env.voice).toBeNull();
    vi.stubEnv('GROQ_API_KEY', 'g');
    expect(env.voice).toMatchObject({ key: 'g', model: 'whisper-large-v3' });
  });

  it('streams the coach', async () => {
    const event = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    play(
      lines(
        event('message_start', { message: { ...message([]), stop_reason: null } }),
        event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
        event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Have dal ' } }),
        event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'and curd.' } }),
        event('content_block_stop', { index: 0 }),
        event('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }),
        event('message_stop', {}),
      ),
    );
    expect(await talk(question('Dinner?'), 'Be kind')).toEqual({ answer: 'Have dal and curd.' });
  });
});
