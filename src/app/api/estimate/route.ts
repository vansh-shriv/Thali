import { estimateMeal, estimateRequest, spendAi } from '@/server/ai';
import { getDb } from '@/server/db';
import { HttpError, json, readJson, requireSameOrigin, requireUser, route } from '@/server/http';

export const maxDuration = 90;

export const POST = route(async (request) => {
  requireSameOrigin(request);
  const user = await requireUser(request);
  const body = estimateRequest.safeParse(await readJson(request, 4_000_000));
  if (!body.success)
    throw new HttpError(
      400,
      'bad_request',
      'Describe the meal in up to 1,500 characters, or add a JPEG, PNG or WebP photo.',
    );
  await spendAi(await getDb(), user.id);
  return json({ items: await estimateMeal(body.data) });
});
