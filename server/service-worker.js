// The server supplies "files" and "version" from the built offline entry point.
const prefix = 'watchpeak-reader-'
const cacheName = prefix + version
const reader = '/offline'
const assets = new Set(files)
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const previousReader = (await caches.keys()).some((key) => key.startsWith(prefix))
      const cache = await caches.open(cacheName)
      await cache.addAll(
        [reader, ...files].map((path) => new Request(path, { cache: 'reload', credentials: 'omit' })),
      )
      // Upgrade the original connection-error screen immediately. It held no cached assets.
      if (self.registration.active && !previousReader) await self.skipWaiting()
    })(),
  )
})

// Let an older worker finish serving open tabs. Never reload an unsaved edit.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith(prefix) && key !== cacheName)
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

async function cached(path) {
  try {
    return await caches.match(path, { cacheName })
  } catch {
    return undefined
  }
}

async function navigate(request) {
  try {
    return await fetch(request)
  } catch (error) {
    const fallback = await cached(reader)
    if (fallback) return fallback
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('authorization') || request.headers.has('range'))
    return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    // Don't handle authentication, webhooks, downloads or payment returns.
    if (
      !/^\/(?:$|(?:title|explore|rankings|person|members)\/[^/]+$|(?:offline|watchlist|compare|install|community|studio|methodology|workspace|pricing|profile)$)/.test(
        url.pathname,
      )
    )
      return
    if (/[?&](?:code|state|token(?:_hash)?|access_token|checkout|session_id|error)=/i.test(url.search))
      return
    event.respondWith(navigate(request))
  } else if (!url.search && assets.has(url.pathname)) {
    event.respondWith(cached(url.pathname).then((hit) => hit || fetch(request)))
  }
})
