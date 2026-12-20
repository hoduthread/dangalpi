const prefix = 'knit:' + self.registration.scope + ':'
const key = prefix + '__BUILD__'
const assets = __ASSETS__
self.addEventListener('message', (event) => {
  if (event.data === 'APPLY_UPDATE') event.waitUntil(self.skipWaiting())
})
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const existing = await caches.has(key)
      const cache = await caches.open(key)
      try {
        for (let i = 0; i < assets.length; i += 20)
          await cache.addAll(
            assets
              .slice(i, i + 20)
              .map((path) => new Request(new URL(path, self.registration.scope), { cache: 'reload' })),
          )
      } catch (error) {
        if (!existing) await caches.delete(key)
        throw error
      }
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      const stale = (await caches.keys()).filter((name) => name.startsWith(prefix) && name !== key)
      // Other tabs may still need lazy-loaded modules from the previous build.
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      if (tabs.filter((tab) => tab.url.startsWith(self.registration.scope)).length > 1) stale.pop()
      await Promise.all(stale.map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  let url = e.request.url
  if (e.request.mode === 'navigate') {
    const path = url.split(/[?#]/, 1)[0].slice(self.registration.scope.length)
    const page = !path || path.endsWith('/') ? path + 'index.html' : path
    // A link may point to a page published after this worker was installed.
    // Substituting the reader here also breaks its relative script URLs.
    if (!assets.includes(page)) {
      if (!path.endsWith('/') && assets.includes(path + '/index.html')) {
        const directory = new URL(e.request.url)
        directory.pathname += '/'
        e.respondWith(Response.redirect(directory.href, 302))
      }
      return
    }
    url = new URL(page, self.registration.scope).href
  }
  // Module requests carry Origin while precache GETs may not. Only match our
  // own immutable list of public files, never arbitrary pages or user data.
  const path = url.slice(self.registration.scope.length)
  if (!assets.includes(path)) {
    if (path.startsWith('assets/')) {
      e.respondWith(
        (async () => {
          for (const name of await caches.keys()) {
            if (!name.startsWith(prefix) || name === key) continue
            const hit = await caches.match(url, { cacheName: name, ignoreVary: true })
            if (hit) return hit
          }
          return fetch(e.request)
        })(),
      )
    }
    return
  }
  e.respondWith(
    caches
      .open(key)
      .then((cache) => cache.match(url, { ignoreVary: true }))
      .then((hit) => hit || fetch(e.request)),
  )
})
