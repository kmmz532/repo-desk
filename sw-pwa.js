// Cache only public application assets for this release.
const prefix = 'low-latte:pwa:' + self.registration.scope + ':';
const cacheName = prefix + '20261216-35';
const shell = [
  './index.html',
  './manifest.webmanifest?v=20261216-35',
  './assets/icon.svg?v=20261216-35',
  './assets/icon-192.png?v=20261216-35',
  './assets/icon-512.png?v=20261216-35',
  './assets/vendor/material-icons/sprite.svg?v=20261216-35',
  './assets/vendor/beercss/button.css?v=20261216-35',
  './assets/vendor/beercss/chip.css?v=20261216-35',
  './app.js?v=20261216-35',
  './config.js?v=20261216-35',
  './assets/style.css?v=20261216-35',
  './assets/theme.js?v=20261216-35',
  './assets/auth.js?v=20261216-35',
  './assets/bulk.js?v=20261216-35',
  './assets/recovery.js?v=20261216-35',
  './assets/github.js?v=20261216-35',
  './assets/operations.js?v=20261216-35',
  './assets/history.js?v=20261216-35',
  './assets/history-plan.js?v=20261216-35',
  './assets/history-transfer.js?v=20261216-35',
  './assets/history-anchors.js?v=20261216-35',
  './assets/history-checkpoint.js?v=20261216-35',
  './assets/forks.js?v=20261216-35',
  './assets/transfer.js?v=20261216-35',
  './assets/repository-dialogs.js?v=20261216-35',
  './assets/repository-list.js?v=20261216-35',
  './assets/session.js?v=20261216-35',
  './assets/ui.js?v=20261216-35',
  './assets/help.js?v=20261216-35',
  './assets/pwa.js?v=20261216-35',
];
const root = new URL(self.registration.scope);
const allowed = new Set(shell.map((path) => new URL(path, root).href));
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(
        shell.map(
          (path) =>
            new Request(new URL(path, root), { cache: 'reload', credentials: 'same-origin' }),
        ),
      );
      // Activate only after the complete new shell has been saved.
      // Existing pages are not automatically reloaded by this worker.
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (
          (name.startsWith(prefix) && name !== cacheName) ||
          name.startsWith('markdown-studio:' + self.registration.scope + ':')
        )
          await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('message', (event) => {
  if (event.data?.type === 'activate-update') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== root.origin) return;
  const navigation =
    request.mode === 'navigate' &&
    (url.pathname === root.pathname || url.pathname === new URL('index.html', root).pathname);
  if (navigation) {
    // Never store query parameters, including OAuth callback codes.
    event.respondWith(
      (async () => {
        // An online reload must not be served an old application shell.
        // Fetch the canonical path, never the OAuth callback query.
        try {
          return await fetch(new URL('index.html', root), {
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          });
        } catch {
          const cache = await caches.open(cacheName);
          return (await cache.match(new URL('index.html', root))) || Response.error();
        }
      })(),
    );
    return;
  }
  if (!allowed.has(url.href)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(request)) || fetch(request);
    })(),
  );
});
