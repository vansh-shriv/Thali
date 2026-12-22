import { z } from 'zod';
import { dateSchema } from '@/core/records';
import { askCoach, spendAi } from '@/server/ai';
import { coachPrompt } from '@/server/coach';
import { getDb } from '@/server/db';
import { HttpError, readJson, requireSameOrigin, requireUser, route } from '@/server/http';

export const maxDuration = 90;

const body = z.object({
  today: dateSchema,
  time: z.string().regex(/^\d{2}:\d{2}$/),
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(4000) }))
    .min(1)
    .max(12),
});

export const POST = route(async (request) => {
  requireSameOrigin(request);
  const user = await requireUser(request);
  const parsed = body.safeParse(await readJson(request, 100_000));
  if (!parsed.success || parsed.data.messages[0].role !== 'user' || parsed.data.messages.at(-1)!.role !== 'user')
    throw new HttpError(400, 'bad_request', 'Type a question first.');
  const db = await getDb();
  const system = await coachPrompt(db, user.id, parsed.data.today, parsed.data.time);
  if (!system) throw new HttpError(409, 'no_plan', 'Set up your plan first, then ask again.');
  await spendAi(db, user.id);
  const answer = await askCoach(system, parsed.data.messages, request.signal);
  return new Response(answer, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
});
