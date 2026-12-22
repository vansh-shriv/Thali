import { isBarcode, readProduct } from '@/core/barcode';
import { env } from '@/server/env';
import { HttpError, json, requireUser, route } from '@/server/http';

const FIELDS = 'product_name,generic_name,brands,serving_quantity,serving_quantity_unit,nutrition,nutriments';

/** Looks a packet up in Open Food Facts. It goes through our server so that their service never sees who is asking. */
export const GET = route<{ params: Promise<{ code: string }> }>(async (request, { params }) => {
  await requireUser(request);
  const { code } = await params;
  if (!isBarcode(code)) throw new HttpError(400, 'bad_barcode', 'That is not a complete barcode. Check the digits.');

  const unavailable = () =>
    new HttpError(503, 'lookup_down', 'The product database is not answering. Add the food from its label instead.');
  let response: Response;
  try {
    response = await fetch(`${env.foodDataUrl}/api/v3.6/product/${code}.json?fields=${FIELDS}`, {
      headers: { 'User-Agent': `Thali/1.0 (${env.contactEmail ?? env.appUrl})`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw unavailable();
  }
  if (response.status !== 404 && !response.ok) throw unavailable();
  const food = readProduct(await response.json().catch(() => null), code);
  if (!food)
    throw new HttpError(
      404,
      'not_found',
      'This packet is not in the database, or its nutrition label is missing. Add it from the label.',
    );
  return json({ food }, 200, { 'Cache-Control': 'private, max-age=86400' });
});
