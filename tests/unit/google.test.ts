import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getAuth } from '@/server/auth';
import type { Db } from '@/server/db';
import { account, session, user } from '@/server/schema';
import { testDb } from '../helpers/db';

const site = 'https://thali.example';
const password = 'only used in this test';
const run = Date.now();
let n = 0;
const gmail = () => `person-${run}-${n++}@gmail.com`;

let db: Db;
let close: () => Promise<void>;
/** What the stand-in for Google says about whoever signs in, by the code it handed out */
const people = new Map<string, Record<string, unknown>>();
const asked: URLSearchParams[] = [];

beforeAll(async () => {
  ({ db, close } = await testDb());
  Object.assign(globalThis, { thaliDb: Promise.resolve(db) });
  vi.stubEnv('APP_URL', site);
  vi.stubEnv('GOOGLE_CLIENT_ID', 'client-id');
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'client-secret');
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    if (String(url) !== 'https://oauth2.googleapis.com/token') throw new Error(`Unexpected request to ${url}`);
    const form = new URLSearchParams(String(init?.body));
    asked.push(form);
    const claims = { iss: 'https://accounts.google.com', aud: 'client-id', ...people.get(form.get('code')!) };
    return Response.json({
      access_token: 'secret-access-token',
      refresh_token: 'secret-refresh-token',
      id_token: `${encode({ alg: 'RS256' })}.${encode(claims)}.signature`,
      expires_in: 3600,
      token_type: 'Bearer',
      scope: 'openid email profile',
    });
  });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await close();
});

async function call(path: string, init: { body?: object; cookie?: string } = {}) {
  const auth = await getAuth();
  const response = await auth.handler(
    new Request(`${site}/api/auth${path}`, {
      method: init.body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', origin: site, cookie: init.cookie ?? '' },
      body: init.body && JSON.stringify(init.body),
    }),
  );
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  return { response, cookie, to: response.headers.get('location') };
}
const signUp = (email: string) => call('/sign-up/email', { body: { name: 'x', email, password } });
const signIn = (email: string) => call('/sign-in/email', { body: { email, password } });

/** The whole trip: ask to sign in, come back from Google with a code */
async function google(email: string, claims: Record<string, unknown> = {}) {
  const start = await call('/sign-in/social', {
    body: { provider: 'google', callbackURL: '/welcome', errorCallbackURL: '/sign-in?google=failed' },
  });
  const url = new URL((await start.response.json()).url);
  const code = `code-${run}-${n++}`;
  people.set(code, {
    sub: `google-${email}`,
    email,
    email_verified: true,
    name: 'Their Real Name',
    picture: 'https://lh3.googleusercontent.com/a/photo',
    ...claims,
  });
  const back = await call(`/callback/google?code=${code}&state=${url.searchParams.get('state')}`, {
    cookie: start.cookie,
  });
  return { ...back, url };
}
const find = async (email: string) => {
  const [person] = await db.select().from(user).where(eq(user.email, email));
  if (!person) return null;
  const logins = await db.select().from(account).where(eq(account.userId, person.id));
  const sessions = await db.select().from(session).where(eq(session.userId, person.id));
  return { person, logins, sessions, ways: logins.map((l) => l.providerId) };
};

describe('someone new', () => {
  it('gets an account that holds their email address and nothing else about them', async () => {
    const email = gmail();
    const { url, to, cookie } = await google(email.replace('person', 'Person'));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'client-id',
      redirect_uri: `${site}/api/auth/callback/google`,
      prompt: 'select_account',
      code_challenge_method: 'S256',
    });
    expect(asked.at(-1)!.get('code_verifier')).toBeTruthy();
    expect(to).toBe('/welcome');
    expect(cookie).toContain('session_token');

    const found = (await find(email))!;
    expect(found.person).toMatchObject({ name: email.replace('person', 'Person').split('@')[0], image: null });
    expect(found.person.emailVerified).toBe(true);
    expect(found.ways).toEqual(['google']);
    expect(JSON.stringify(found)).not.toMatch(/secret-|Real Name|googleusercontent/);
  });

  it('comes back to the same account, even after changing the address of their Google account', async () => {
    const email = gmail();
    const sub = `google-${run}-moves`;
    await google(email, { sub });
    await google(gmail(), { sub });
    const found = (await find(email))!;
    expect(found.ways).toEqual(['google']);
    expect(found.sessions).toHaveLength(2);
  });

  it('is turned away when the server only takes invited addresses', async () => {
    vi.stubEnv('ALLOWED_EMAILS', 'someone@example.com');
    const email = gmail();
    const { to } = await google(email);
    vi.stubEnv('ALLOWED_EMAILS', '');
    expect(to).toMatch(/^\/sign-in\?google=failed&error=signups_closed/);
    expect(await find(email)).toBeNull();
  });
});

describe('someone who already has a password account with the same address', () => {
  it('gets the account to themselves, because a stranger may have made it', async () => {
    const email = gmail();
    const { cookie: strangersCookie } = await signUp(email);
    const before = (await find(email))!;
    expect(before.ways).toEqual(['credential']);

    expect((await google(email)).to).toBe('/welcome');
    const after = (await find(email))!;
    expect(after.person.id).toBe(before.person.id);
    expect(after.person.emailVerified).toBe(true);
    expect(after.ways).toEqual(['google']);
    expect(after.sessions).toHaveLength(1);

    expect((await signIn(email)).response.status).toBe(401);
    const stranger = await call('/get-session', { cookie: strangersCookie });
    expect(await stranger.response.json()).toBeNull();
  });

  it('keeps the password when the address was confirmed before', async () => {
    const email = gmail();
    await signUp(email);
    await db.update(user).set({ emailVerified: true }).where(eq(user.email, email));
    expect((await google(email)).to).toBe('/welcome');
    expect((await find(email))!.ways.sort()).toEqual(['credential', 'google']);
    expect((await signIn(email)).response.status).toBe(200);
  });

  it('has to use the password when Google does not run the mailbox', async () => {
    const email = `person-${run}@yahoo.example`;
    await signUp(email);
    for (const claims of [{}, { email_verified: false, hd: 'yahoo.example' }]) {
      const { to } = await google(email, claims);
      expect(to).toMatch(/^\/sign-in\?google=failed&error=(email_has_password|account_not_linked)/);
    }
    expect((await find(email))!.ways).toEqual(['credential']);
    expect((await signIn(email)).response.status).toBe(200);
    // A Workspace domain is run by Google
    expect((await google(email, { hd: 'yahoo.example' })).to).toBe('/welcome');
  });
});

it('sends people back to the sign-in page when they cancel, or when the answer was not meant for them', async () => {
  const start = async () => {
    const { response, cookie } = await call('/sign-in/social', {
      body: { provider: 'google', callbackURL: '/welcome', errorCallbackURL: '/sign-in?google=failed' },
    });
    return { cookie, state: new URL((await response.json()).url).searchParams.get('state') };
  };
  const { state, cookie } = await start();
  const cancelled = await call(`/callback/google?error=access_denied&state=${state}`, { cookie });
  expect(cancelled.to).toMatch(/^\/sign-in\?google=failed&error=access_denied/);

  // Someone else's link, opened in a browser that never asked to sign in
  const email = gmail();
  people.set('forged', { sub: 'forged', email, email_verified: true });
  const forged = await call(`/callback/google?code=forged&state=${(await start()).state}`);
  expect(forged.to).toMatch(/\/sign-in\?google=failed&error=state_mismatch/);
  expect(forged.cookie).not.toContain('session_token');
  expect(await find(email)).toBeNull();
});
