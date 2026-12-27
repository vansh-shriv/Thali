import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import type { Mutation } from '../../src/core/sync';
import type { Profile } from '../../src/core/types';

export const PASSWORD = 'correct horse battery';
/** Wednesday, half past one in the afternoon in India */
export const NOW = new Date('2026-12-23T13:30:00+05:30');
export const TODAY = '2026-12-23';

/** An invented person */
export const plan: Profile = {
  birthMonth: 6,
  birthYear: 1996,
  heightCm: 178,
  sex: 'm',
  goalLow: 70,
  goalHigh: 74,
  activity: 1.35,
  pace: 0.5,
  eggs: true,
  startDate: TODAY,
  startWeight: 88,
  kcal: 1940,
  checkedOn: null,
  swaps: {},
};

const origin = 'http://localhost:3210';
export const newEmail = () => `${randomUUID()}@example.com`;

export async function createAccount(context: BrowserContext, email = newEmail()) {
  const response = await context.request.post('/api/auth/sign-up/email', {
    data: { email, password: PASSWORD, name: 'Test' },
    headers: { origin },
  });
  expect(response.ok()).toBe(true);
  return email;
}
export async function signIn(context: BrowserContext, email: string, password = PASSWORD) {
  return context.request.post('/api/auth/sign-in/email', { data: { email, password }, headers: { origin } });
}
/** Plays Google's sign-in page from here on: someone signs in as `email`, or presses Cancel if there is none */
export async function googleUser(context: BrowserContext, email: string | null, claims: object = {}) {
  await context.unroute('https://accounts.google.com/**');
  await context.route('https://accounts.google.com/**', (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const back = new URL(asked.get('redirect_uri')!);
    back.searchParams.set('state', asked.get('state')!);
    if (email) {
      const who = { sub: `google-${email}`, email, email_verified: true, name: 'Real Name', ...claims };
      back.searchParams.set('code', Buffer.from(JSON.stringify(who)).toString('base64url'));
    } else back.searchParams.set('error', 'access_denied');
    return route.fulfill({ status: 302, headers: { location: back.href } });
  });
}
/** The address in the newest email with this subject */
export async function emailedLink(context: BrowserContext, to: string, subject: string) {
  let link: string | undefined;
  await expect(async () => {
    const inbox = await (await context.request.get(`http://localhost:3211/inbox/${encodeURIComponent(to)}`)).json();
    const email = (inbox as { subject: string; text: string }[]).findLast((m) => m.subject === subject);
    link = /https?:\/\/\S+/.exec(email?.text ?? '')?.[0];
    expect(link).toBeTruthy();
  }).toPass({ timeout: 5000 });
  return link!;
}
export async function push(context: BrowserContext, changes: Omit<Mutation, 'id'>[]) {
  for (let i = 0; i < changes.length; i += 200) {
    const mutations = changes.slice(i, i + 200).map((c) => ({ id: randomUUID(), ...c }));
    const response = await context.request.post('/api/sync', { data: { cursor: 0, mutations }, headers: { origin } });
    expect(response.ok()).toBe(true);
    expect((await response.json()).rejected).toEqual([]);
  }
}
/** What the server has, as another device would see it */
export async function pull(context: BrowserContext) {
  const response = await context.request.post('/api/sync', { data: { cursor: 0, mutations: [] }, headers: { origin } });
  return (await response.json()).rows as { entity: string; key: string; data: Record<string, unknown> | null }[];
}

type Fixtures = {
  /** Someone with an account and a plan, on the Today page, at half past one */
  app: Page;
  email: string;
  problems: string[];
};
export const test = base.extend<Fixtures>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => {
        // Without a network, Next says that it loads the next page in full; the service worker then answers from its copy.
        // Playwright's recorder tries to fetch a copy of photos on the screen, which the security policy does not allow.
        if (
          m.type() === 'error' &&
          !/Failed to load resource|net::ERR_|Falling back to browser navigation|Connecting to 'blob:/.test(m.text())
        )
          problems.push(m.text());
      });
      await use(problems);
      expect(problems, 'errors in the browser console').toEqual([]);
    },
    { auto: true },
  ],
  email: async ({ context }, use) => use(await createAccount(context)),
  app: async ({ page, context, email }, use) => {
    expect(email).toBeTruthy();
    await push(context, [{ entity: 'profile', key: 'me', patch: plan }]);
    await page.clock.install({ time: NOW });
    await page.goto('/today');
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    await use(page);
  },
});
export { expect };

export const saved = (page: Page) =>
  expect(async () => {
    const waiting = await page.evaluate(async () => {
      const id = localStorage.getItem('thali:user');
      const db = await new Promise<IDBDatabase>((done, fail) => {
        const request = indexedDB.open(`thali-${id}`);
        request.onsuccess = () => done(request.result);
        request.onerror = () => fail(request.error);
      });
      const count = await new Promise<number>((done) => {
        const request = db.transaction('queue').objectStore('queue').count();
        request.onsuccess = () => done(request.result);
      });
      db.close();
      return count;
    });
    expect(waiting).toBe(0);
  }).toPass({ timeout: 10_000 });

/** Looks for anything that a screen reader, a keyboard or weak eyes would trip over */
export async function accessible(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect.soft(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
}
