const prefix = 'knit:' + self.registration.scope + ':'
const key = prefix + '__BUILD__'
const assets = __ASSETS__
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(key)
      for (let i = 0; i < assets.length; i += 20)
        await cache.addAll(
          assets
            .slice(i, i + 20)
            .map((path) => new Request(new URL(path, self.registration.scope), { cache: 'reload' })),
        )
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== key) await caches.delete(name)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  let url = e.request.url
  if (e.request.mode === 'navigate') {
    const path = url.split('?')[0].slice(self.registration.scope.length)
    url = new URL(assets.includes(path) ? path : 'index.html', self.registration.scope).href
  }
  // Module requests carry Origin while precache GETs may not. Only match our
  // own immutable list of public files, never arbitrary pages or user data.
  if (!assets.includes(url.slice(self.registration.scope.length))) return
  e.respondWith(
    caches
      .open(key)
      .then((cache) => cache.match(url, { ignoreVary: true }))
      .then((hit) => hit || fetch(e.request)),
  )
})
