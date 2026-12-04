/*
 * SurfLog service worker: keeps the app shell on the phone so the app opens
 * on the beach with no network. It never caches the API: the app already keeps
 * its own data on the phone (form lists, last conditions, sessions waiting to
 * be sent), with dates, so nothing stale is shown as fresh.
 *
 * - Pages: network first, cached shell when offline (a new version is picked
 *   up as soon as there is network).
 * - /assets/* (hashed by Vite), icons: cache first, they never change.
 */
// Replaced at build time by a fingerprint of the built files (vite.config.js):
// every deployment changes sw.js, so the browser installs the new worker and
// `activate` deletes the previous cache. Nothing piles up between releases.
const VERSION = 'surflog-__BUILD__';
const SHELL = '/';
const STATIC = /^\/(assets\/|icons\/|favicon\.svg$|manifest\.webmanifest$)/;

/** Asset URLs referenced by the shell and its CSS (woff2 fonts only: every browser with a service worker reads woff2). */
async function shellAssets(html) {
  const urls = new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]));
  for (const css of [...urls].filter((u) => u.endsWith('.css'))) {
    const text = await (await fetch(css)).text();
    for (const m of text.matchAll(/url\((\/assets\/[^)]+\.woff2)\)/g)) urls.add(m[1]);
  }
  return [...urls, '/favicon.svg', '/manifest.webmanifest', '/icons/icon-192.png'];
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const res = await fetch(SHELL, { cache: 'no-cache' });
    await cache.put(SHELL, res.clone());
    await cache.addAll(await shellAssets(await res.text()));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(request);
        if (res.ok) (await caches.open(VERSION)).put(SHELL, res.clone());
        return res;
      } catch {
        return (await caches.match(SHELL, { ignoreVary: true })) ?? Response.error();
      }
    })());
    return;
  }

  if (STATIC.test(url.pathname)) {
    event.respondWith((async () => {
      // ignoreVary: precached copies have no Origin header, the page's crossorigin requests do.
      const hit = await caches.match(request, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) (await caches.open(VERSION)).put(request, res.clone());
      return res;
    })());
  }
});
