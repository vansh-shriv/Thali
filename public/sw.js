/*
 * Offline use. The app's pages are static, so a copy of each is kept and used when the network is missing or slow.
 * Personal data never passes through here: it lives in IndexedDB, and /api requests always go to the network.
 */
const PAGES = 'thali-pages-1';
const FILES = 'thali-files-1';
/** The body finder's models, about 5 MB. They have a version in their address, so a new one needs a new name here. */
const MODELS = 'thali-models-1';
const SHELL = ['/today', '/eat', '/move', '/progress', '/settings', '/setup'];
const MAX_FILES = 250;
const SLOW = 4000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (![PAGES, FILES, MODELS].includes(name)) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('message', (event) => {
  if (event.data === 'keep-pages') event.waitUntil(keepPages());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/') || url.pathname.endsWith('.wasm')) return event.respondWith(file(request));
  if (url.pathname.startsWith('/models/')) return event.respondWith(file(request, MODELS));
  if (request.mode === 'navigate') {
    if (SHELL.includes(url.pathname)) event.respondWith(page(request, url.pathname));
    else if (url.pathname === '/') event.respondWith(fetch(request).catch(() => kept('/today')));
    return;
  }
  // What Next.js fetches when moving between pages. The address contains a hash of the request, so it can be reused.
  if (SHELL.includes(url.pathname) && url.searchParams.has('_rsc')) event.respondWith(transition(request));
});

/** Hashed files never change, so the first copy is good forever */
async function file(request, name = FILES) {
  const cache = await caches.open(name);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_FILES))) await cache.delete(old);
  }
  return response;
}

/** Network first, so a new version shows up at once. The kept copy steps in after four seconds or when there is no network. */
async function page(request, path) {
  const network = fetch(request).then(async (response) => {
    if (response.ok && !response.redirected) await (await caches.open(PAGES)).put(path, response.clone());
    return response;
  });
  const copy = await caches.match(path, { cacheName: PAGES, ignoreVary: true });
  if (!copy) return network.catch(() => kept(path));
  return Promise.race([network.catch(() => copy), new Promise((done) => setTimeout(() => done(copy), SLOW))]);
}

async function transition(request) {
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected) await (await caches.open(PAGES)).put(request, response.clone());
    return response;
  } catch (error) {
    const copy = await caches.match(request, { cacheName: PAGES, ignoreVary: true });
    if (copy) return copy;
    throw error;
  }
}

const kept = async (path) =>
  (await caches.match(path, { cacheName: PAGES, ignoreVary: true })) ??
  (await caches.match('/today', { cacheName: PAGES, ignoreVary: true })) ??
  new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Offline</title><body style="font:18px/1.5 system-ui;padding:2rem"><h1>You are offline</h1><p>Open Thali once with a connection and it will work without one after that.</p>', {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });

/** Saves every page and the files it needs, so that pages never visited before also open offline */
async function keepPages() {
  const pages = await caches.open(PAGES);
  // Page transitions kept for an older version of the app are no longer reachable
  for (const request of await pages.keys()) if (new URL(request.url).search) await pages.delete(request);
  for (const path of SHELL) {
    try {
      const response = await fetch(path, { credentials: 'same-origin', redirect: 'manual' });
      if (!response.ok) continue;
      const html = await response.clone().text();
      await pages.put(path, response);
      const files = new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) ?? []);
      await Promise.all([...files].map((f) => file(new Request(f)).catch(() => {})));
    } catch {
      return; // Offline again. The next visit finishes the job.
    }
  }
}
