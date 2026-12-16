// Retire only the previous editor's caches; leave its saved documents untouched.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      const prefix = 'markdown-studio:' + self.registration.scope + ':';
      for (const key of await caches.keys()) if (key.startsWith(prefix)) await caches.delete(key);
      await self.registration.unregister();
    })(),
  ),
);
