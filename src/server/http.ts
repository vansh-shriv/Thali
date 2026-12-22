import 'server-only';
import { getAuth } from './auth';
import { env } from './env';

/** An error that is meant for the person using the app. Anything else that is thrown becomes a plain 500. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' };
export const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

type Handler<C> = (request: Request, context: C) => Promise<Response>;

export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      if (error instanceof HttpError)
        return json({ error: { code: error.code, message: error.message } }, error.status, error.headers);
      // Log where and what, never the request body: it holds health data
      console.error(`${request.method} ${new URL(request.url).pathname} failed:`, error);
      return json(
        { error: { code: 'server_error', message: 'Something went wrong on our side. Try again in a moment.' } },
        500,
      );
    }
  };
}

export async function requireUser(request: Request) {
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) throw new HttpError(401, 'signed_out', 'Sign in to continue.');
  return session.user;
}

/** Stops other websites from making a signed-in browser change data here */
export function requireSameOrigin(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'same-origin') return;
  const origin = request.headers.get('origin');
  if (!origin || !env.trustedOrigins.includes(origin))
    throw new HttpError(403, 'bad_origin', 'This request came from another site.');
}

/** Reads a JSON body, giving up as soon as it is larger than `maxBytes` */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const tooLarge = () => new HttpError(413, 'too_large', 'That is too much data to send at once.');
  if (Number(request.headers.get('content-length') ?? 0) > maxBytes) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'bad_json', 'The request could not be read.');
  }
}
