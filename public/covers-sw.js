// Keeps book covers on the device. Every Open Library cover goes through redirects the browser can't cache, about half a
// second each time, so each cover is saved the first time it loads and served from here after that. Nothing else the app
// requests is touched, so the app itself always loads fresh.
const cacheName = 'covers-v1'
const maxCovers = 2000

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', event => {
  const { method, url } = event.request
  if (method === 'GET' && url.startsWith('https://covers.openlibrary.org/')) event.respondWith(cover(event))
})

async function cover(event) {
  const { url } = event.request
  const cache = await caches.open(cacheName).catch(() => undefined)
  const saved = await cache?.match(url).catch(() => undefined)
  if (saved) return saved
  let response
  // Asked for with CORS, so a missing cover can be told from a real one and isn't saved.
  try { response = await fetch(url, { mode: 'cors', credentials: 'omit' }) }
  catch { return fetch(event.request) }
  if (cache && response.ok) event.waitUntil(save(cache, url, response.clone()).catch(() => {}))
  return response
}

async function save(cache, url, response) {
  await cache.put(url, response)
  // Oldest first.
  const saved = await cache.keys()
  await Promise.all(saved.slice(0, Math.max(0, saved.length - maxCovers)).map(request => cache.delete(request)))
}
