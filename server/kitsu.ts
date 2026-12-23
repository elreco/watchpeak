import type { Episode, Card } from '../shared/model.ts'
import { cached, json, optional } from './network.ts'

const endpoint = 'https://kitsu.app/api/edge/'
const options = { headers: { Accept: 'application/vnd.api+json' }, redirect: 'error' } as const

// Request the release that Kitsu explicitly maps to the requested MAL entry.
// An unrelated included resource or ambiguous mapping cannot supply a score.
export function mappedAnime(payload: any, key: string) {
  if (!Array.isArray(payload?.data) || !Array.isArray(payload.included)) return
  const ids = new Set<string>()
  for (const entry of payload.data) {
    const item = entry?.relationships?.item?.data
    if (
      entry?.type === 'mappings' &&
      entry.attributes?.externalSite === 'myanimelist/anime' &&
      entry.attributes.externalId === key &&
      item?.type === 'anime' &&
      /^[1-9]\d{0,8}$/.test(item.id)
    )
      ids.add(item.id)
  }
  if (ids.size !== 1) return
  const matches = payload.included.filter(
    (x: any) => x?.type === 'anime' && ids.has(x.id) && x.attributes && !x.attributes.nsfw,
  )
  if (matches.length === 1) return matches[0]
}
export function kitsuMapping(key: string) {
  return json(
    endpoint +
      'mappings?filter[externalSite]=myanimelist%2Fanime&filter[externalId]=' +
      key +
      '&include=item',
    options,
    3500,
    true,
  )
}

// Episode metadata is separate from rating freshness. Use the fixed publisher
// endpoint for each page, even when the response contains an external next URL.
export async function kitsuEpisodes(id: string, count?: number): Promise<Episode[]> {
  if (!/^[1-9]\d{0,8}$/.test(id)) return []
  const limit = typeof count === 'number' && Number.isSafeInteger(count) && count > 0 ? count : 10000
  const rows = await cached('kitsu-episodes:' + id + ':' + limit, 3600000, async () => {
    const page = (offset: number) =>
      json(
        endpoint + 'anime/' + id + '/episodes?sort=number&page[limit]=20&page[offset]=' + offset,
        options,
        2600,
      )
    const head = await page(0)
    const total = head?.meta?.count
    if (!Array.isArray(head?.data) || !Number.isSafeInteger(total) || total < 0 || total > 100000)
      throw Error('Épisodes Kitsu indisponibles')
    const last = Math.ceil(Math.min(total, limit) / 20) - 1
    // Bound a long-running series to six requests, including its latest episodes.
    const pages = Array.from({ length: Math.min(5, Math.max(0, last)) }, (_, i) => i + 1)
    if (last > 5) pages.splice(3, 2, last - 1, last)
    const tail = await Promise.all(pages.map((n) => optional(page(20 * n))))
    const index = new Map<number, Episode | null>()
    for (const result of [head, ...tail]) {
      if (!Array.isArray(result?.data)) continue
      for (const row of result.data) {
        const a = row?.attributes
        const n = a?.number
        if (row?.type !== 'episodes' || !Number.isSafeInteger(n) || n < 1 || n > limit) continue
        const date = typeof a.airdate === 'string' ? a.airdate.slice(0, 10) : undefined
        if (date && !(Date.parse(date) <= Date.now())) continue
        if (!date && !a.canonicalTitle && !a.titles?.en) continue
        index.set(
          n,
          index.has(n)
            ? null
            : {
                s: 1,
                e: n,
                name: a.canonicalTitle || a.titles?.en || 'E' + n,
                date,
                image: a.thumbnail?.original,
                minutes: a.length,
                scores: {},
              },
        )
      }
    }
    return [...index.values()].filter((e): e is Episode => !!e).sort((a, b) => a.e - b.e)
  })
  // Each response has its own mutable scores for community votes.
  return rows.map((e) => ({ ...e, scores: {} }))
}

export function episodeList(rows: Episode[], count: unknown) {
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 1 || count > 2500)
    return rows
  // Only a release with a confirmed length (or a published airing position)
  // can supply missing numbers. No score, title or date is inferred.
  const entries = new Map(rows.filter((e) => e.e <= count).map((e) => [e.e, e]))
  for (let n = 1; n <= count; n++)
    if (!entries.has(n)) entries.set(n, { s: 1, e: n, name: 'E' + n, scores: {} })
  return [...entries.values()].sort((a, b) => a.e - b.e)
}

// Search without a second per-result call when AniList is unavailable.
export async function kitsuSearch(query: string): Promise<Card[]> {
  const params = new URLSearchParams({ 'filter[text]': query, include: 'mappings', 'page[limit]': '7' })
  const result = await json(endpoint + 'anime?' + params, options, 2600)
  const items = new Map<string, string>()
  for (const entry of result.included ?? []) {
    const attrs = entry?.attributes
    if (
      entry?.type === 'mappings' &&
      attrs?.externalSite === 'myanimelist/anime' &&
      /^[1-9]\d{0,8}$/.test(attrs.externalId)
    )
      items.set(entry.id, attrs.externalId)
  }
  return (result.data ?? []).flatMap((row: any) => {
    const a = row?.attributes
    if (row?.type !== 'anime' || a?.nsfw !== false || !a?.canonicalTitle) return []
    const ids = new Set<string>()
    for (const entry of row.relationships?.mappings?.data ?? []) {
      const id = items.get(entry?.id)
      if (entry.type === 'mappings' && id) ids.add(id)
    }
    if (ids.size !== 1) return []
    return [
      {
        kind: 'anime',
        id: 'anime-' + [...ids][0],
        name: a.titles?.en || a.canonicalTitle,
        year: a.startDate?.slice(0, 4) || '',
        poster: a.posterImage?.medium,
      },
    ]
  })
}
