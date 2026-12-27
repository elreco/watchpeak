// Keep provenance separate from provider JSON and private request metadata.
const timestamps = new WeakMap<object, number>()
export const cacheTime = (payload: unknown) =>
  payload && typeof payload === 'object' ? timestamps.get(payload) : undefined
export function dated<T>(payload: T, stamp: number | undefined) {
  if (payload && typeof payload === 'object' && stamp !== undefined) timestamps.set(payload, stamp)
  return payload
}
const cache = new Map<string, { end: number; promise: Promise<unknown> }>()
// Expired responses were ignored on reads but could retain entire series
// in RAM until 400 unrelated keys arrived. Keep the existing revalidation cadence.
setInterval(() => {
  const now = Date.now()
  for (const [key, entry] of cache) if (entry.end <= now) cache.delete(key)
}, 60_000).unref()
export function cached<T>(key: string, ms: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && hit.end > Date.now()) return hit.promise as Promise<T>
  if (cache.size >= 400) cache.delete(cache.keys().next().value!)
  const promise = load().catch((error) => {
    if (cache.get(key)?.promise === promise) cache.delete(key)
    throw error
  })
  cache.set(key, { end: Date.now() + ms, promise })
  return promise
}
// Provider payloads stay inside adapters. Never log URLs with query credentials.
export class ProviderError extends Error {
  readonly status: number
  constructor(url: string, status: number) {
    super(new URL(url).hostname + ' HTTP ' + status)
    this.status = status
  }
}
export async function json(
  url: string,
  options: RequestInit = {},
  timeout = 5500,
  ratings = false,
): Promise<any> {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeout),
    headers: {
      'User-Agent': 'WatchPeak/1.0',
      Accept: 'application/json',
      ...(ratings ? { 'Cache-Control': 'no-cache' } : {}),
      ...options.headers,
    },
  })
  if (!res.ok) throw new ProviderError(url, res.status)
  // Never relabel missing freshness information as a new observation.
  const stamp = ratings ? responseTime(res.headers) : undefined
  return dated(await res.json(), stamp)
}
// A proxy may reset Age or omit it, while Date still shows an old response.
// A current Date alone cannot prove freshness. Allow for small clock differences.
function responseTime(headers: Headers, now = Date.now()) {
  const age = headers.get('age')
  const date = Date.parse(headers.get('date') ?? '')
  const origin = Number.isFinite(date) && date <= now - 60000 ? date : undefined
  if (age === null) return origin
  const seconds = Number(age)
  if (!/^\d+$/.test(age) || !Number.isSafeInteger(seconds) || seconds > now / 1000) return origin
  return Math.min(origin ?? now, now - seconds * 1000)
}

// Adapters request HTML from specific providers only. Bound the decoded
// size and share provider backoff, while keeping only parsed scores in cache.
const pageBackoff = new Map<string, number>()
export async function providerPage(url: string, timeout: number) {
  const { origin } = new URL(url)
  if (
    ![
      'https://www.tvmaze.com',
      'https://www.allocine.fr',
      'https://www.metacritic.com',
      'https://widget.justwatch.com',
    ].includes(origin)
  )
    return
  if (Date.now() < (pageBackoff.get(origin) ?? 0)) return
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
    headers: {
      'User-Agent': 'WatchPeak/1.0 (+https://www.watchpeak.app)',
      Accept: 'text/html',
      ...(origin === 'https://widget.justwatch.com'
        ? { 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8' }
        : {}),
    },
  })
  if (response.status === 429 || response.status === 503) {
    const retry = response.headers.get('retry-after') ?? ''
    const until = /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry)
    pageBackoff.set(origin, Math.max(Date.now() + 60_000, Number.isFinite(until) ? until : 0))
  }
  const maxBytes = 2 * 1024 * 1024
  if (
    response.status !== 200 ||
    !response.body ||
    !/^text\/html\b/i.test(response.headers.get('content-type') ?? '') ||
    Number(response.headers.get('content-length')) > maxBytes
  ) {
    await response.body?.cancel()
    return
  }
  const time = responseTime(response.headers) ?? Date.parse(response.headers.get('date') ?? '')
  const chunks: Uint8Array[] = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > maxBytes) return
    chunks.push(chunk)
  }
  return { html: Buffer.concat(chunks).toString('utf8'), time }
}
// A slow upstream cache is an opportunity to ask a second, more
// specific endpoint. Never throw away the first successful response.
export function shouldRecheck(payload: unknown) {
  const stamp = cacheTime(payload)
  return stamp !== undefined && Date.now() - stamp >= 3600000
}
export const liveJson = (url: string, options: RequestInit = {}, timeout?: number) =>
  json(url, options, timeout, true)

export function graph(
  url: string,
  query: string,
  variables: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  return liveJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ query, variables }),
  }).then((x) => dated(x.data, cacheTime(x)))
}
export function optional<T>(p: Promise<T>): Promise<T | undefined> {
  return p.catch(() => undefined)
}
export const escapeQuery = encodeURIComponent
