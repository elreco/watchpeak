import { z } from 'zod'
import { allocineIds, allocineUrl } from '../shared/providerLinks.ts'
import { maxAgeMs } from '../shared/freshness.ts'
import type { Episode } from '../shared/model.ts'
import { cached, json, cacheTime, dated, liveJson, optional } from './network.ts'

// These are Watch Peak's contracts with an authorised gateway. HTTP Age alone
// cannot establish when a reseller last checked the original platform.
function endpoint(value: string) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error('URL du fournisseur invalide')
  return url
}
function auth(token?: string): Record<string, string> {
  return token ? { Authorization: 'Bearer ' + token } : {}
}
const timestamp = z.iso.datetime({ offset: true })
function observation(payload: unknown, value: unknown) {
  const date = timestamp.safeParse(value)
  if (!date.success) return
  const stamp = Date.parse(date.data)
  const now = Date.now()
  if (!Number.isFinite(stamp) || stamp > now + 30000) return
  const oldest = Math.min(stamp, cacheTime(payload) ?? now)
  if (now - oldest < maxAgeMs) return oldest
}

const titleId = z.string().regex(/^tt\d{7,10}$/)
const positive = z.number().int().positive()
const imdbScore = z.object({
  aggregateRating: z.number().min(1).max(10),
  voteCount: positive,
})
const episode = z.object({
  id: titleId,
  series: z.object({
    displayableEpisodeNumber: z.object({
      displayableSeason: z.object({ season: positive }),
      episodeNumber: z.object({ episodeNumber: positive }),
    }),
  }),
  ratingsSummary: imdbScore,
})
const summary = 'ratingsSummary { aggregateRating voteCount }'
const movieQuery = 'query WatchPeak($id: ID!) { title(id: $id) { id ' + summary + ' } }'
// A very long series may exceed the page budget. Prioritise the newest episodes.
const seriesQuery = `query WatchPeak($id: ID!, $after: ID) {
  title(id: $id) {
    id ${summary}
    episodes {
      episodes(first: 100, after: $after, sort: {by: EPISODE_THEN_RELEASE, order: DESC}) {
        pageInfo { hasNextPage endCursor }
        edges { node {
          id
          series { displayableEpisodeNumber { displayableSeason { season } episodeNumber { episodeNumber } } }
          ${summary}
        } }
      }
    }
  }
}`
type ImdbEpisode = z.infer<typeof episode>
type ImdbResult = {
  ratingsSummary?: z.infer<typeof imdbScore>
  episodes: ImdbEpisode[]
}
export async function imdbGraph(id: string, series: boolean): Promise<ImdbResult | undefined> {
  const { IMDB_GRAPHQL_URL, IMDB_GRAPHQL_TOKEN } = process.env
  if (!IMDB_GRAPHQL_URL || !titleId.safeParse(id).success) return
  const url = endpoint(IMDB_GRAPHQL_URL)
  const deadline = Date.now() + 5500
  const cursors = new Set<string>()
  const result: ImdbResult = { episodes: [] }
  let after: string | null = null
  for (let page = 0; page < 12; page++) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    const response = await optional(
      liveJson(
        url.href,
        {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', ...auth(IMDB_GRAPHQL_TOKEN) },
          body: JSON.stringify({
            query: series ? seriesQuery : movieQuery,
            variables: series ? { id, after } : { id },
          }),
        },
        remaining,
      ),
    )
    const title = response?.data?.title
    const time = observation(response, response?.extensions?.observedAt)
    if (title?.id !== id || time === undefined || response?.errors?.length) break
    const score = imdbScore.safeParse(title.ratingsSummary)
    if (score.success && !result.ratingsSummary) result.ratingsSummary = dated(score.data, time)
    const list = title.episodes?.episodes
    if (!series || !Array.isArray(list?.edges)) break
    for (const edge of list.edges.slice(0, 100)) {
      const row = episode.safeParse(edge?.node)
      if (row.success && row.data.id !== id) result.episodes.push(dated(row.data, time))
    }
    const next: unknown = list.pageInfo?.endCursor
    if (!list.pageInfo?.hasNextPage || !next || typeof next !== 'string' || cursors.has(next)) break
    cursors.add(next)
    after = next
  }
  if (result.ratingsSummary || result.episodes.length) return result
}

export function attachImdb(episodes: Episode[], rows: ImdbEpisode[]) {
  const coords = new Map<string, ImdbEpisode | null>()
  const ids = new Set<string>()
  const duplicates = new Set<string>()
  for (const row of rows) {
    const n = row.series.displayableEpisodeNumber
    const key = n.displayableSeason.season + 'x' + n.episodeNumber.episodeNumber
    if (ids.has(row.id)) duplicates.add(row.id)
    ids.add(row.id)
    coords.set(key, coords.has(key) ? null : row)
  }
  for (const ep of episodes) {
    const row = coords.get(ep.s + 'x' + ep.e)
    if (!row || duplicates.has(row.id) || (ep.imdbId && ep.imdbId !== row.id)) continue
    const stamp = cacheTime(row)
    if (stamp === undefined || Date.now() - stamp >= maxAgeMs) continue
    ep.imdbId = row.id
    ep.scores.IMDb = row.ratingsSummary.aggregateRating
    ep.imdbVotes = row.ratingsSummary.voteCount
    ;(ep.cacheAt ??= {}).IMDb = stamp
  }
}
const frenchScore = z.object({
  score: z.number().positive().max(5),
  count: positive,
  observedAt: timestamp,
})
// Look up identifiers only. Ambiguous results never select a title by fuzzy name.
export async function frenchId(id: string, series: boolean) {
  if (!titleId.safeParse(id).success) return
  const prop = series ? 'P1267' : 'P1265'
  const known = allocineIds[(series ? 'series-' : 'movie-') + id]
  if (known) return known
  return cached('link:' + prop + ':' + id, 24 * 3600_000, async () => {
    const base = 'https://www.wikidata.org/w/api.php?format=json&action='
    const found = await json(
      base + 'query&list=search&srlimit=2&srsearch=haswbstatement:P345=' + id,
      { redirect: 'error' },
      1500,
    )
    const hits = found?.query?.search
    if (!Array.isArray(hits) || hits.length !== 1 || !/^Q\d+$/.test(hits[0]?.title)) return
    const q = hits[0].title
    const entity = await json(
      base + 'wbgetentities&ids=' + q + '&props=claims',
      { redirect: 'error' },
      1600,
    )
    const claims = entity?.entities?.[q]?.claims
    function unique(code: string) {
      const rows: unknown[] = Array.isArray(claims?.[code]) ? claims[code] : []
      const values = new Set(
        rows.flatMap((row: any) =>
          row?.rank !== 'deprecated' && row?.mainsnak?.property === code
            ? [row.mainsnak.datavalue?.value]
            : [],
        ),
      )
      return values.size === 1 ? [...values][0] : undefined
    }
    const value = unique(prop)
    if (unique('P345') === id && typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value))
      return Number(value)
  })
}

async function maviFeed(id: string, series: boolean, token: string) {
  const match = await frenchId(id, series)
  if (!match) return []
  const route = series ? 'series' : 'movie'
  const url = 'https://api.maviapi.com/v1/sites/allocine/' + route + '?id=' + match + '&max_age=120'
  const data = await liveJson(url, { redirect: 'error', headers: auth(token) }, 3150)
  if (data?.id !== match || data.url !== allocineUrl(match, series)) return []
  const time = observation(data, data.fetched_at)
  if (time === undefined) return []
  const age = z.number().finite().nonnegative().optional().safeParse(data.age)
  if (!age.success) return []
  const oldest = Math.min(time, Date.now() - (age.data ?? 0) * 1000)
  if (Date.now() - oldest >= maxAgeMs) return []
  return (['spectators', 'press'] as const).flatMap((group) => {
    const r = data.ratings?.[group]
    if (r?.out_of !== 5) return []
    const parsed = frenchScore.safeParse({
      score: r.rating,
      count: group === 'press' ? r.reviews_count : r.ratings_count,
      observedAt: data.fetched_at,
    })
    if (!parsed.success) return []
    return [
      dated(
        {
          source: group === 'press' ? 'AlloCiné presse' : 'AlloCiné',
          url: allocineUrl(match, series),
          value: parsed.data.score,
          count: parsed.data.count,
        },
        oldest,
      ),
    ]
  })
}

export async function allocineFeed(id: string, series: boolean) {
  const { ALLOCINE_FEED_URL, ALLOCINE_FEED_TOKEN, MAVI_API_KEY } = process.env
  if (!titleId.safeParse(id).success) return []
  if (!ALLOCINE_FEED_URL) return MAVI_API_KEY ? maviFeed(id, series, MAVI_API_KEY) : []
  const url = endpoint(ALLOCINE_FEED_URL)
  const type = series ? 'series' : 'movie'
  url.searchParams.set('imdbId', id)
  url.searchParams.set('type', type)
  const data = await liveJson(url.href, { redirect: 'error', headers: auth(ALLOCINE_FEED_TOKEN) }, 3200)
  const known = allocineIds[type + '-' + id]
  if (
    data?.imdbId !== id ||
    data.type !== type ||
    !positive.safeParse(data.allocineId).success ||
    (known && data.allocineId !== known)
  )
    return []
  return (['audience', 'press'] as const).flatMap((key) => {
    const rating = frenchScore.safeParse(data[key])
    if (!rating.success) return []
    const time = observation(data, rating.data.observedAt)
    if (time === undefined) return []
    return [
      dated(
        {
          source: key === 'audience' ? 'AlloCiné' : 'AlloCiné presse',
          url: allocineUrl(data.allocineId, series),
          value: rating.data.score,
          count: rating.data.count,
        },
        time,
      ),
    ]
  })
}
