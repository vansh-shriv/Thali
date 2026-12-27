import type { Mutation, SyncResponse } from '@/core/sync';
import { getDb } from '@/server/db';
import { env } from '@/server/env';
import { HttpError, json, readJson, requireSameOrigin, requireUser, route } from '@/server/http';
import { sync, syncRequestSchema } from '@/server/sync';

export const POST = route(async (request) => {
  requireSameOrigin(request);
  const user = await requireUser(request);
  const body = syncRequestSchema.safeParse(await readJson(request, 2_000_000));
  if (!body.success)
    throw new HttpError(
      400,
      'bad_request',
      'The app sent something this server does not understand. Reload to update it.',
    );
  const result = await sync(await getDb(), user.id, {
    cursor: body.data.cursor,
    mutations: body.data.mutations as Mutation[],
  });
  return json({
    user: { id: user.id, name: user.name, email: user.email },
    features: { ai: env.ai !== null, voice: env.voice !== null },
    ...result,
  } satisfies SyncResponse);
});
