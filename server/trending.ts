import { maxProviderAgeMs, refreshMs } from '../shared/freshness.ts'
import type { Trending, TrendingItem } from '../shared/pages.ts'
import { cacheTime, cached, liveJson, optional } from './network.ts'
import { traktHeaders } from './screen.ts'

export function parseTrending(payload: unknown, kind: 'movie' | 'series'): TrendingItem[] {
  if (!Array.isArray(payload)) return []
  const type = kind === 'movie' ? 'movie' : 'show'
  const out: TrendingItem[] = []
  for (const entry of payload) {
    const item = entry?.[type]
    const imdb = item?.ids?.imdb
    if (
      !/^tt\d{7,10}$/.test(imdb) ||
      typeof item?.title !== 'string' ||
      !item.title.trim() ||
      !Number.isSafeInteger(entry.watchers) ||
      entry.watchers <= 0
    )
      continue
    const src = item.images?.poster?.[0]
    const poster =
      typeof src === 'string' &&
      /^media\.trakt\.tv\/(shows|movies)\/\d+\/[a-z]+\/poster\.(webp|jpg)$/.test(src)
        ? 'https://' + src
        : undefined
    out.push({
      id: kind + '-' + imdb,
      kind,
      name: item.title.trim().slice(0, 200),
      year: Number.isInteger(item.year) ? String(item.year) : '',
      poster,
      watchers: entry.watchers,
    })
  }
  return out
}

const previous = new Map<'series' | 'movie', Trending>()

async function readCategory(kind: 'series' | 'movie') {
  const type = kind === 'movie' ? 'movies' : 'shows'
  const raw = await optional(
    liveJson(
      'https://api.trakt.tv/' + type + '/trending?limit=12&extended=images',
      { headers: traktHeaders(), redirect: 'error' },
      3400,
    ),
  )
  // Trakt serves a shared chart for up to an hour. Polling its endpoint
  // must never advance the observation time of a cached response.
  const at = cacheTime(raw) ?? Date.now()
  const items = parseTrending(raw, kind)
  if (items.length) previous.set(kind, { at, items })
  return previous.get(kind)
}

export async function trending() {
  if (!process.env.TRAKT_CLIENT_ID) return
  const results = await cached('trending:now', refreshMs, () =>
    Promise.all([readCategory('movie'), readCategory('series')]),
  )
  const fresh = results.filter((r): r is Trending => !!r && Date.now() - r.at < maxProviderAgeMs)
  const sorted = fresh.flatMap((r) => r.items).sort((a, b) => b.watchers - a.watchers)
  const seen = new Set<string>()
  const items = sorted.filter((t) => !seen.has(t.id) && seen.add(t.id))
  return items.length ? { items, at: Math.min(...fresh.map((r) => r.at)) } : undefined
}
