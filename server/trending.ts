import { refreshMs } from '../shared/freshness.ts'
import { validCount } from '../shared/model.ts'
import type { Trending, TrendingItem, DailyItem } from '../shared/pages.ts'
import { cacheTime, cached, liveJson, optional } from './network.ts'
import { traktHeaders, hasTmdb, tmdb, tmdbImage } from './screen.ts'

function excerpt(value: unknown) {
  if (typeof value !== 'string') return
  const text = value.trim()
  return text.length > 420 ? text.slice(0, 420).replace(/\s+\S*$/, '') + '…' : text || undefined
}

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
    const art = item.images?.fanart?.[0]
    const englishSynopsis = excerpt(item.overview)
    out.push({
      ...(typeof art === 'string' &&
      /^media\.trakt\.tv\/(shows|movies)\/\d+\/[a-z]+\/fanart\.(webp|jpg)$/.test(art)
        ? { background: 'https://' + art }
        : {}),
      ...(englishSynopsis ? { englishSynopsis } : {}),
      id: kind + '-' + imdb,
      kind,
      name: item.title.trim().slice(0, 200),
      year: Number.isInteger(item.year) ? String(item.year) : '',
      poster,
      watchers: entry.watchers,
      ...(validCount(item.votes) ? { votes: item.votes } : {}),
    })
  }
  return out
}

const previous = new Map<'series' | 'movie', Trending>()

async function readCategory(kind: 'series' | 'movie') {
  const type = kind === 'movie' ? 'movies' : 'shows'
  const raw = await optional(
    liveJson(
      'https://api.trakt.tv/' + type + '/trending?limit=12&extended=full,images',
      { headers: traktHeaders(), redirect: 'error' },
      3400,
    ),
  )
  // Trakt serves a shared chart for up to an hour. Polling its endpoint
  // must never advance the observation time of a cached response.
  const at = cacheTime(raw) ?? Date.now()
  const items = parseTrending(raw, kind)
  if (items.length && at >= (previous.get(kind)?.at ?? 0)) previous.set(kind, { at, items })
  return previous.get(kind)
}

export async function trending(): Promise<Trending | undefined> {
  const [results, chart] = await Promise.all([
    process.env.TRAKT_CLIENT_ID
      ? cached('trending:now', refreshMs, () =>
          Promise.all([readCategory('movie'), readCategory('series')]),
        )
      : [],
    hasTmdb ? dailyWithFallback() : undefined,
  ])
  const fresh = results.flatMap((r) => (r ? [r] : []))
  const sorted = fresh.flatMap((r) => r.items).sort((a, b) => b.watchers - a.watchers)
  const seen = new Set<string>()
  const items = sorted.filter((t) => !seen.has(t.id) && seen.add(t.id))
  return items.length || chart?.daily?.length
    ? { items, daily: chart?.daily, at: Math.min(chart?.at ?? Infinity, ...fresh.map((r) => r.at)) }
    : undefined
}

// Keep a small, bounded reverse index independent of the short-lived ratings cache.
// A chart refresh normally needs only one TMDB request plus any new identifiers.
const links = new Map<string, string>()
let lastDaily: Pick<Trending, 'daily' | 'at'> | undefined
// The sitemap can reuse this public chart without polling any connector.
export const publishedDaily = () => lastDaily?.daily
// The homepage may refresh summaries only for titles in our current charts or directory.
export function isTrendingId(id: string) {
  return (
    !!lastDaily?.daily?.some((t) => t.id === id) ||
    [...previous.values()].some((chart) => chart.items.some((t) => t.id === id))
  )
}

// Do not hold up the Trakt results if reverse lookups time out on a cold machine.
// The shared refresh continues for subsequent visitors.
async function dailyWithFallback() {
  const request = cached('trending:day', 10 * 60000, readDaily)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      request,
      new Promise<typeof lastDaily>((resolve) => {
        timer = setTimeout(() => resolve(lastDaily), 4200)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
export async function dailyChart(
  payload: unknown,
  resolve: (key: string) => Promise<string | undefined>,
) {
  if (!Array.isArray(payload)) return []
  const rows = payload.slice(0, 20)
  const daily: (DailyItem | undefined)[] = []
  let index = 0
  async function worker() {
    while (index < rows.length) {
      const i = index++
      const row = rows[i]
      const media = row?.media_type
      if (row?.adult || (media !== 'tv' && media !== 'movie') || !validCount(row.id)) continue
      const tv = media === 'tv'
      const name = tv ? row.name : row.title
      if (typeof name !== 'string' || !name.trim()) continue
      const original = tv ? row.original_name : row.original_title
      const year = tv ? row.first_air_date : row.release_date
      const imdb = await optional(resolve(media + '/' + row.id))
      if (!imdb || !/^tt\d{7,10}$/.test(imdb)) continue
      const kind = tv ? 'series' : 'movie'
      daily[i] = {
        id: kind + '-' + imdb,
        kind,
        name: name.trim().slice(0, 200),
        originalName: typeof original === 'string' ? original.trim().slice(0, 200) : undefined,
        year: typeof year === 'string' ? (year.match(/^\d{4}/)?.[0] ?? '') : '',
        poster: tmdbImage(row.poster_path, 'w342'),
        background: tmdbImage(row.backdrop_path, 'w1280'),
        synopsis: excerpt(row.overview),
        votes: validCount(row.vote_count) ? row.vote_count : undefined,
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker))
  return daily.filter((row): row is DailyItem => !!row)
}
async function readDaily() {
  const raw = await optional(tmdb('trending/all/day?language=fr-FR', true))
  const at = cacheTime(raw) ?? Date.now()
  if (lastDaily && at < lastDaily.at) return lastDaily
  const daily = await dailyChart(raw?.results, async (key) => {
    const hit = links.get(key)
    if (hit) return hit
    const result = await tmdb(key + '/external_ids')
    if (
      result?.id !== Number(key.split('/')[1]) ||
      typeof result.imdb_id !== 'string' ||
      !/^tt\d{7,10}$/.test(result.imdb_id)
    )
      return
    if (links.size >= 80) links.delete(links.keys().next().value!)
    links.set(key, result.imdb_id)
    return result.imdb_id
  })
  if (daily.length) lastDaily = { daily, at }
  return lastDaily
}
