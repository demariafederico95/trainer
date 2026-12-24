const scope = self.registration.scope;
const prefix = 'trainer:' + scope + ':';
const cacheName = prefix + '6.9.7';
const resources = ['index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png']
  .map(file => new URL(file, scope).href);
const home = resources[0];
const previous = /^trainer-v6\.(?:[5-8]-learning|9(?:\.1)?-bodyweight|9\.2-cardio)$/;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(resources.map(url => new Request(url, {cache:'reload'})));
    return self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) {
        await caches.delete(name);
      } else if (previous.test(name)) {
        // Older releases used one cache per origin. Don't clear another app's scope.
        const old = await caches.open(name);
        const keys = await old.keys();
        if (keys.length && keys.every(req => req.url.startsWith(scope))) await caches.delete(name);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const key = url.href === scope ? home : url.href;
  if (!resources.includes(key)) return;
  event.respondWith((async () => {
    // Both entry URLs use the same offline copy, including all exercise photos.
    if (key === home) {
      let response;
      try {
        response = await fetch(request, {cache:'no-cache'});
        if (response.ok) return response;
      } catch {}
      const fallback = await caches.match(home, {cacheName});
      return fallback || response || Response.error();
    }
    return await caches.match(key, {cacheName}) || fetch(request);
  })());
});
