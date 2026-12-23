import { constants } from 'node:fs'
import { frenchId } from './allocine.ts'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { allocineUrl } from '../shared/providerLinks.ts'
import { maxAgeMs } from '../shared/freshness.ts'
import type { Episode } from '../shared/model.ts'
import { cacheTime, dated, liveJson, optional } from './network.ts'

// Direct, timestamped feeds. HTTP Age alone cannot establish the date of an observation.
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
// A self-hosted installation can mount its own authorised, timestamped records.
// Only read bounded regular files named after a validated IMDb id.
async function localScore(folder: string, type: string, id: string) {
  const f = await open(
    join(folder, type + '-' + id + '.json'),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    const meta = await f.stat()
    if (!meta.isFile() || meta.size > 16384 || Date.now() - meta.mtimeMs >= maxAgeMs) return
    const buf = Buffer.alloc(16385)
    const { bytesRead } = await f.read(buf)
    if (bytesRead > 16384 || bytesRead !== meta.size) return
    return dated(JSON.parse(buf.toString('utf8', 0, bytesRead)), meta.mtimeMs)
  } finally {
    await f.close()
  }
}

export async function allocineFeed(id: string, series: boolean) {
  const { ALLOCINE_RATINGS_DIR, ALLOCINE_FEED_URL, ALLOCINE_FEED_TOKEN } = process.env
  if (!titleId.safeParse(id).success) return []
  const type = series ? 'series' : 'movie'
  let data
  if (ALLOCINE_RATINGS_DIR) {
    data = await optional(localScore(ALLOCINE_RATINGS_DIR, type, id))
  } else if (ALLOCINE_FEED_URL) {
    const url = endpoint(ALLOCINE_FEED_URL)
    url.searchParams.set('imdbId', id)
    url.searchParams.set('type', type)
    data = await liveJson(url.href, { redirect: 'error', headers: auth(ALLOCINE_FEED_TOKEN) }, 3200)
  } else return []
  const known = frenchId(type + '-' + id)
  if (
    data?.imdbId !== id ||
    data.type !== type ||
    !positive.max(999999999).safeParse(data.allocineId).success ||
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
