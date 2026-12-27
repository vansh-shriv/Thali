import 'server-only';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { AiFailure, type AiService, type Photo } from './ai-service';

/**
 * Groq, from https://console.groq.com. It has a free plan with small limits for each model. Its model that sees photos is
 * small: it overlooks things when it also has to know the food list, and the list uses up its allowance. So that model
 * only says what is in the photo, and the larger one, which knows Indian food well, turns those words into the answer.
 */
export type GroqConfig = { key: string; model: string; photoModel: string; url: string };

/** Smaller, and used when the day's allowance of the usual model runs out. It has one of its own. */
const SPARE = 'openai/gpt-oss-20b';

const TIMEOUT = 20_000;
/** How long to queue for a place in the minute's allowance. With both models, it has to fit in the route's 90 seconds. */
const LONGEST_QUEUE = 32_000;

const LOOK = `You are the eyes of a food diary used in India. Someone who cannot see this photo will work out the calories from your words. Write one line for each separate food, bowl or drink:
number of pieces - what it looks like (shape, colour, texture, pieces you recognise) - your best guess of the dish - its size in centimetres: how wide, how high a mound is, how full a bowl is. A dinner plate is about 26 cm across.
Look everywhere: breads, rice, every bowl, chutney, pickle, salad, sweets, drinks. Be brief. Count pieces one by one, also those half hidden under others.
Look-alikes:
- Beans: kidney-shaped is rajma, round is chole.
- Yellow rice with curry leaves: whole long grains are lemon rice, broad thin flakes are poha, which also has peanuts (small, reddish-brown) and potato.
- Puffed fried bread: a puri is about 10 cm wide, one of 14 cm or more is a bhatura. Rolls that are brown on top and white and soft where torn are pav.
- Yellow spongy squares with mustard seeds and curry leaves are dhokla.
- Flatbread: count whole breads. A thick stuffed paratha cut into 4 triangles is 1. A thin roti folded into a half-moon or a triangle is 1 each. Say so if there is any sign of a filling, such as orange or green showing through. A rolled dosa hides its filling, so say nothing about it.
Leave out water, leaves used as a plate, cutlery and garnish. If there is no food, write: No food.`;

const reply = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }), finish_reason: z.string() })),
});
const failure = z.object({ error: z.object({ message: z.string(), code: z.string().nullish() }) });

export function groq(config: GroqConfig): AiService {
  /** The two model families name their "think less, and keep it to yourself" settings differently */
  const quick = (model: string) =>
    model.startsWith('openai/')
      ? { reasoning_effort: 'low', include_reasoning: false }
      : model.startsWith('qwen/')
        ? { reasoning_effort: 'none', reasoning_format: 'hidden' }
        : {};

  const call = async (body: { model: string } & Record<string, unknown>, signal: AbortSignal) => {
    const response = await fetch(`${config.url}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...quick(body.model), ...body }),
      signal,
    }).catch((error: unknown) => {
      if (signal.aborted && signal.reason?.name !== 'TimeoutError') throw error;
      throw new AiFailure('down', `Groq could not be reached: ${(error as Error).name}`);
    });
    if (!response.ok) throw await explain(response, body.model);
    return response;
  };

  const withSpare = <T>(attempt: (model: string) => Promise<T>) =>
    attempt(config.model).catch((error: unknown) => {
      if (!(error instanceof AiFailure) || error.kind !== 'busy') throw error;
      return attempt(SPARE);
    });
  /** The words of one answer */
  const ask = async (body: { model: string } & Record<string, unknown>) => {
    const response = await call(body, AbortSignal.timeout(TIMEOUT));
    return reply.parse(await response.json()).choices[0]?.message.content ?? '';
  };
  const look = async (system: string, text: string, photo: Photo) => {
    const seen = await ask({
      model: config.photoModel,
      temperature: 0.2,
      max_completion_tokens: 800,
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: [
            { type: 'text', text },
            { type: 'image_url', image_url: { url: `data:${photo.type};base64,${photo.data}` } },
          ],
        },
      ],
    });
    if (!seen.trim()) throw new AiFailure('unreadable', `Groq ${config.photoModel}: nothing was said about the photo`);
    return wholeBreads(seen.trim());
  };
  const describe: AiService['describe'] = ({ system, text, photo }) =>
    patiently(() => look(system, text, photo)).catch((error: unknown) => {
      if (error instanceof AiFailure) error.part = 'photo';
      throw error;
    });

  return {
    describe,

    async answer({ system, text, photo, schema }) {
      const seen = photo && (await describe({ system: LOOK, text: 'What food is in this photo?', photo }));
      return withSpare((model) =>
        patiently(async () => {
          const said = await ask({
            model,
            temperature: 0.2,
            max_completion_tokens: 3000,
            messages: [
              { role: 'system', content: system },
              {
                role: 'user',
                content: seen ? `${text}\n\nThe photo, in the words of someone who looked at it:\n${seen}` : text,
              },
            ],
            response_format: {
              type: 'json_schema',
              json_schema: { name: 'answer', strict: true, schema: plain(schema) },
            },
          });
          const parsed = schema.safeParse(readJson(said));
          if (!parsed.success)
            throw new AiFailure('unreadable', `Groq ${model}: the answer was not in the right shape`);
          return parsed.data;
        }),
      );
    },

    async *chat({ system, messages, signal }) {
      const response = await withSpare((model) =>
        call(
          {
            model,
            stream: true,
            max_completion_tokens: 2000,
            messages: [{ role: 'system', content: system }, ...messages],
          },
          AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
        ),
      );
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      try {
        let rest = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return;
          const lines = (rest + value).split('\n');
          rest = lines.pop()!;
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const event = readJson(line.slice(5)) as
              { error?: { message?: string }; choices?: { delta?: { content?: string } }[] } | undefined;
            if (event?.error) throw new AiFailure('down', `Groq: ${event.error.message}`);
            const words = event?.choices?.[0]?.delta?.content;
            if (words) yield words;
          }
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
    },
  };
}

/**
 * Tries again after a garbled answer or a hiccup, once. When the free plan's allowance for the minute is used up, it
 * queues for as long as Groq asks, which is what the scan on the screen is for.
 */
async function patiently<T>(attempt: () => Promise<T>): Promise<T> {
  let stumbles = 0;
  for (const started = Date.now(); ;) {
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof AiFailure)) throw error;
      const wait = error.kind === 'unreadable' ? 0 : Math.max(1, error.waitSeconds) * 1000;
      const queueing = error.kind === 'busy' && error.waitSeconds > 0;
      if ((!queueing && ++stumbles > 1) || Date.now() - started + wait > LONGEST_QUEUE) throw error;
      await sleep(wait);
    }
  }
}

/**
 * A stuffed paratha is served in 4 triangles. Both models kept counting them as 4 parathas, whatever the instructions
 * said, so the words from the photo are put right before the second model reads them.
 */
export function wholeBreads(seen: string) {
  return seen
    .split('\n')
    .map((line) => {
      const says = (...words: RegExp[]) => words.every((word) => word.test(line));
      if (!says(/triang/i, /paratha|parantha|flatbread|kulcha/i, /stuffed|filling/i) || says(/cut into/i)) return line;
      // The number that counts the pieces, not one that numbers the line or gives a size
      return line.replace(/\d+(?=\s+(?:\w+\s+){0,2}(?:pieces?|triang))/i, (n) =>
        +n >= 4 ? `${+n / 4} whole, cut into ${n}` : n,
      );
    })
    .join('\n');
}

/** The schema as Groq wants it: without the note about which JSON Schema version it is */
function plain(schema: z.ZodType) {
  const json = z.toJSONSchema(schema);
  delete json.$schema;
  return json;
}

function readJson(text: string | null | undefined): unknown {
  try {
    return JSON.parse(text ?? '');
  } catch {
    return undefined;
  }
}

/** Why Groq refused a request */
export async function explain(response: Response, model: string) {
  const { status } = response;
  const error = failure.safeParse(await response.json().catch(() => null)).data?.error;
  // Groq repeats a garbled answer in the details, so only the summary goes into the log
  const detail = `Groq ${model} ${status} ${error?.code ?? ''}: ${error?.message.slice(0, 300) ?? 'no details'}`;
  if (status === 429) return new AiFailure('busy', detail, Number(response.headers.get('retry-after')) || 1);
  if (status === 498 || status === 503) return new AiFailure('busy', detail);
  if (status === 404)
    return new AiFailure('down', `${detail} Pick another with AI_MODEL, AI_PHOTO_MODEL or AI_VOICE_MODEL.`, Infinity);
  if (status === 401 || status === 403) return new AiFailure('down', `${detail} Check GROQ_API_KEY.`, Infinity);
  return new AiFailure([400, 413, 422].includes(status) ? 'unreadable' : 'down', detail);
}
