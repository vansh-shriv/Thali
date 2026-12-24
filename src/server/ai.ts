import 'server-only';
import { eq, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import type { MealItem } from '../core/types';
import { AiFailure, type AiService, type ChatMessage } from './ai-service';
import { claude } from './claude';
import type { Db } from './db';
import { env } from './env';
import { groq } from './groq';
import { HttpError } from './http';
import { CHECK_PHOTO, mealRead, READ_MEAL, toMealItems } from './meal-reader';
import { aiUsage } from './schema';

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

/** Turns a failure of the AI service into something worth showing */
function explain(error: unknown, who: 'estimate' | 'coach'): never {
  if (!(error instanceof AiFailure)) throw error;
  console.error(`AI ${error.kind}: ${error.message}`);
  const coach = who === 'coach';
  if (error.kind === 'busy' && error.waitSeconds > 90) {
    const wait = waiting(error.waitSeconds);
    throw new HttpError(
      429,
      'ai_limit',
      coach
        ? `The coach has answered all it can for now. Try again in about ${wait}.`
        : error.photosOnly
          ? `Photos are used up for now. Remove the photo and describe the meal, or try again in about ${wait}.`
          : `Estimates are used up for now. Try again in about ${wait}, or search for the food instead.`,
    );
  }
  if (error.kind === 'busy')
    throw new HttpError(503, 'ai_busy', `The ${coach ? 'coach' : 'estimator'} is busy. Try again in a minute.`);
  if (error.kind === 'unreadable' && !coach)
    throw new HttpError(422, 'ai_unreadable', 'That could not be read. Try a different photo or describe the meal.');
  throw new HttpError(
    503,
    'ai_down',
    coach
      ? 'The coach is not available right now. Try again later.'
      : error.photosOnly
        ? 'Photos cannot be read right now. Remove the photo and describe the meal instead.'
        : 'The estimator is not available right now. Search for the food instead.',
  );
}
const waiting = (seconds: number) =>
  seconds < 90 * 60 ? `${Math.ceil(seconds / 60)} minutes` : `${Math.ceil(seconds / 3600)} hours`;

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const estimateRequest = z
  .object({
    text: z.string().trim().max(1500).default(''),
    photo: z.object({ type: z.enum(PHOTO_TYPES), data: z.base64() }).optional(),
  })
  .refine((v) => v.text || v.photo, 'Describe the meal or add a photo.');

export async function estimateMeal({ text, photo }: z.infer<typeof estimateRequest>): Promise<MealItem[]> {
  const found = await service()
    .answer({
      system: READ_MEAL,
      text: [text && `What I ate: ${text}`, photo && CHECK_PHOTO].filter(Boolean).join('\n\n'),
      photo,
      schema: mealRead,
    })
    .catch((error) => explain(error, 'estimate'));
  if (!found)
    throw new HttpError(422, 'ai_unreadable', 'That could not be estimated. Try describing the meal in a few words.');
  return toMealItems(found);
}

/** Streams the coach's answer as plain text */
export async function askCoach(
  system: string,
  messages: ChatMessage[],
  signal: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  const words = service().chat({ system, messages, signal });
  const encoder = new TextEncoder();
  // Wait for the first words, so that a failure before them is still a proper error response
  const first = await words.next().catch((error) => explain(error, 'coach'));
  if (first.done)
    throw new HttpError(422, 'ai_no_answer', 'The coach could not answer that. Try asking it another way.');

  return new ReadableStream({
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
}
