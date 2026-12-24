import { maxProviderAgeMs } from '../shared/freshness.ts'
// Keep provenance separate from provider JSON and private request metadata.
const timestamps = new WeakMap<object, number>()
export const cacheTime = (payload: unknown) =>
  payload && typeof payload === 'object' ? timestamps.get(payload) : undefined
export function dated<T>(payload: T, stamp: number | undefined) {
  if (payload && typeof payload === 'object' && stamp !== undefined) timestamps.set(payload, stamp)
  return payload
}
const cache = new Map<string, { end: number; promise: Promise<unknown> }>()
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
export class StaleResponse extends Error {
  // An expired season can still identify episodes. Only explicitly read its metadata.
  readonly readMetadata: () => Promise<unknown>
  constructor(response: Response) {
    super('Réponse de notes expirée')
    this.readMetadata = () => response.json()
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
  if (ratings && agedResponse(res.headers)) throw new StaleResponse(res)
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
  if (!/^\d+$/.test(age)) return -Infinity
  return Math.min(origin ?? now, now - Number(age) * 1000)
}
export function agedResponse(headers: Headers) {
  const now = Date.now()
  const stamp = responseTime(headers, now)
  return stamp !== undefined && now - stamp >= maxProviderAgeMs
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
