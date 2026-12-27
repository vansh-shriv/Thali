import 'server-only';
import { eq, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import type { MealItem } from '../core/types';
import { AiFailure, type AiService, type ChatMessage } from './ai-service';
import { claude } from './claude';
import type { Db } from './db';
import { env } from './env';
import { PHOTO_ALONE, SEE_FOR_COACH } from './coach';
import { groq } from './groq';
import { HttpError } from './http';
import { mealRead, READ_MEAL, toMealItems } from './meal-reader';
import { aiUsage } from './schema';
import { hear } from './speech';

function settings() {
  const config = env.ai;
  if (!config) throw new HttpError(503, 'ai_off', 'Photo estimates and the coach are not set up on this server.');
  return config;
}
function service(): AiService {
  const config = settings();
  return config.service === 'groq' ? groq(config) : claude(config);
}

/**
 * Counts one request against the person's daily allowance, in one statement so that parallel requests cannot slip past.
 * The total for everyone is checked first, because anyone can make a second account.
 */
export async function spendAi(db: Db, userId: string) {
  const { dailyLimit, dailyTotal } = settings();
  const day = new Date().toISOString().slice(0, 10);
  const [everyone] = await db
    .select({ used: sum(aiUsage.used) })
    .from(aiUsage)
    .where(eq(aiUsage.day, day));
  if (Number(everyone.used ?? 0) >= dailyTotal)
    throw new HttpError(429, 'ai_limit', 'Estimates and the coach are used up for today. They reset overnight.');
  const spent =
    dailyLimit > 0
      ? await db
          .insert(aiUsage)
          .values({ userId, day, used: 1 })
          .onConflictDoUpdate({
            target: [aiUsage.userId, aiUsage.day],
            set: { used: sql`${aiUsage.used} + 1` },
            setWhere: sql`${aiUsage.used} < ${dailyLimit}`,
          })
          .returning({ used: aiUsage.used })
      : [];
  if (!spent.length)
    throw new HttpError(
      429,
      'ai_limit',
      `You have used today’s ${dailyLimit} estimates and questions. They reset overnight.`,
    );
}

type Trouble = { usedUp: (wait: string) => string; unreadable?: string; down: string };
/** What people are told when something does not work: what they can do instead */
const TROUBLE: Record<'estimate' | 'coach', { any: Trouble; photo: Trouble; voice?: Trouble }> = {
  estimate: {
    any: {
      usedUp: (wait) => `Estimates are used up for now. Try again in about ${wait}, or search for the food instead.`,
      unreadable: 'That could not be read. Try a different photo or describe the meal.',
      down: 'The estimator is not available right now. Search for the food instead.',
    },
    photo: {
      usedUp: (wait) =>
        `Photos are used up for now. Remove the photo and describe the meal, or try again in about ${wait}.`,
      unreadable: 'That could not be read. Try a different photo or describe the meal.',
      down: 'Photos cannot be read right now. Remove the photo and describe the meal instead.',
    },
  },
  coach: {
    any: {
      usedUp: (wait) => `The coach has answered all it can for now. Try again in about ${wait}.`,
      down: 'The coach is not available right now. Try again later.',
    },
    photo: {
      usedUp: (wait) => `Photos are used up for now. Ask without one, or try again in about ${wait}.`,
      unreadable: 'That photo could not be read. Try another one, or say what is in it.',
      down: 'The coach cannot see photos right now. Ask without one.',
    },
    voice: {
      usedUp: (wait) => `Spoken questions are used up for now. Type your question, or try again in about ${wait}.`,
      unreadable: 'Nothing was heard. Hold the microphone closer and try again, or type your question.',
      down: 'The coach cannot listen right now. Type your question instead.',
    },
  },
};

/** Turns a failure of the AI service into something worth showing */
function explain(error: unknown, who: 'estimate' | 'coach'): never {
  if (!(error instanceof AiFailure)) throw error;
  console.error(`AI ${error.kind}: ${error.message}`);
  const { usedUp, unreadable, down } = TROUBLE[who][error.part ?? 'any'] ?? TROUBLE[who].any;
  if (error.kind === 'busy' && error.waitSeconds > 90)
    throw new HttpError(429, 'ai_limit', usedUp(waiting(error.waitSeconds)));
  if (error.kind === 'busy')
    throw new HttpError(
      503,
      'ai_busy',
      `The ${who === 'coach' ? 'coach' : 'estimator'} is busy. Try again in a minute.`,
    );
  if (error.kind === 'unreadable' && unreadable) throw new HttpError(422, 'ai_unreadable', unreadable);
  throw new HttpError(503, 'ai_down', down);
}
const waiting = (seconds: number) =>
  seconds < 90 * 60 ? `${Math.ceil(seconds / 60)} minutes` : `${Math.ceil(seconds / 3600)} hours`;

const photo = z.object({ type: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.base64() });
const recording = z.object({ type: z.enum(['audio/webm', 'audio/ogg', 'audio/mp4']), data: z.base64() });

export const estimateRequest = z
  .object({ text: z.string().trim().max(1500).default(''), photo: photo.optional() })
  .refine((v) => v.text || v.photo, 'Describe the meal or add a photo.');

export async function estimateMeal({ text, photo }: z.infer<typeof estimateRequest>): Promise<MealItem[]> {
  const found = await service()
    .answer({
      system: READ_MEAL,
      text: text ? `What I ate: ${text}` : 'Estimate the meal in this photo.',
      photo,
      schema: mealRead,
    })
    .catch((error) => explain(error, 'estimate'));
  if (!found)
    throw new HttpError(422, 'ai_unreadable', 'That could not be estimated. Try describing the meal in a few words.');
  return toMealItems(found);
}

const turn = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().max(4000),
  /** What a photo that came with it showed. The photo itself is not sent a second time. */
  seen: z.string().trim().max(6000).optional(),
});
export const coachRequest = z
  .object({ messages: z.array(turn).min(1).max(12), photo: photo.optional(), voice: recording.optional() })
  .refine(({ messages, photo, voice }) => {
    const [question, ...earlier] = messages.toReversed();
    return (
      messages[0].role === 'user' &&
      question.role === 'user' &&
      Boolean(question.content || photo || voice) &&
      earlier.every((said) => said.content || said.seen)
    );
  }, 'Type a question first.');

/** A question as the model gets it: in words, whatever it was made of */
function inWords({ role, content, seen }: z.infer<typeof turn>): ChatMessage {
  if (!seen) return { role, content };
  return { role, content: `${content || PHOTO_ALONE}\n\n[The photo that I sent with this shows:\n${seen}]` };
}

/**
 * Streams the coach's answer as plain text. A spoken question is turned into words first, and a photo is described by a
 * model that can see. Both are given back, so that they can be shown and be part of the next question.
 */
export async function askCoach(
  system: string,
  { messages, photo, voice }: z.infer<typeof coachRequest>,
  signal: AbortSignal,
): Promise<{ heard?: string; seen?: string; answer: ReadableStream<Uint8Array> }> {
  const heard = voice && (await hear(voice).catch((error) => explain(error, 'coach')));
  const typed = messages.at(-1)!;
  const content = [typed.content, heard].filter(Boolean).join(' ');
  const seen =
    photo &&
    (await service()
      .describe({
        system: SEE_FOR_COACH,
        text: content ? `The question: ${content}` : 'No question came with it.',
        photo,
      })
      .catch((error) => explain(error, 'coach')));
  const words = service().chat({
    system,
    messages: [...messages.slice(0, -1), { ...typed, content, seen }].map(inWords),
    signal,
  });
  const encoder = new TextEncoder();
  // Wait for the first words, so that a failure before them is still a proper error response
  const first = await words.next().catch((error) => explain(error, 'coach'));
  if (first.done)
    throw new HttpError(422, 'ai_no_answer', 'The coach could not answer that. Try asking it another way.');

  const answer = new ReadableStream<Uint8Array>({
    start: (controller) => controller.enqueue(encoder.encode(first.value)),
    async pull(controller) {
      try {
        const next = await words.next();
        if (next.done) controller.close();
        else controller.enqueue(encoder.encode(next.value));
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await words.return();
    },
  });
  return { heard, seen, answer };
}
