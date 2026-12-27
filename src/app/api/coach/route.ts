import { z } from 'zod';
import { dateSchema } from '@/core/records';
import { askCoach, coachRequest, spendAi } from '@/server/ai';
import { coachPrompt } from '@/server/coach';
import { getDb } from '@/server/db';
import { HttpError, readJson, requireSameOrigin, requireUser, route } from '@/server/http';

export const maxDuration = 90;

const now = z.object({ today: dateSchema, time: z.string().regex(/^\d{2}:\d{2}$/) });

export const POST = route(async (request) => {
  requireSameOrigin(request);
  const user = await requireUser(request);
  const body = await readJson(request, 4_000_000);
  const [when, question] = [now.safeParse(body), coachRequest.safeParse(body)];
  if (!when.success || !question.success) throw new HttpError(400, 'bad_request', 'Type a question first.');
  const db = await getDb();
  const system = await coachPrompt(db, user.id, when.data.today, when.data.time);
  if (!system) throw new HttpError(409, 'no_plan', 'Set up your plan first, then ask again.');
  await spendAi(db, user.id);
  const { heard, seen, answer } = await askCoach(system, question.data, request.signal);
  // After a photo or a recording, the first line says what was made of it. The answer follows.
  const first = question.data.photo || question.data.voice ? `${JSON.stringify({ heard, seen })}\n` : '';
  return new Response(joined(first, answer), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
});

function joined(first: string, rest: ReadableStream<Uint8Array>) {
  if (!first) return rest;
  return rest.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      start: (controller) => controller.enqueue(new TextEncoder().encode(first)),
    }),
  );
}
