import { type Episode, keyOf } from '../shared/model.ts'
import { liveJson, json, optional, cached, cacheTime, dated, StaleResponse } from './network.ts'

const env = process.env
export const hasTmdb = !!(env.TMDB_TOKEN || env.TMDB_API_KEY)
export function tmdb(path: string, ratings = false) {
  const addr = new URL('https://api.themoviedb.org/3/' + path)
  if (!env.TMDB_TOKEN && env.TMDB_API_KEY) addr.searchParams.set('api_key', env.TMDB_API_KEY)
  return json(
    addr.href,
    { headers: env.TMDB_TOKEN ? { Authorization: 'Bearer ' + env.TMDB_TOKEN } : {} },
    3800,
    ratings,
  )
}

export function findTmdb(id: string) {
  return cached('tmdb-find:' + id, 60000, () => tmdb('find/' + id + '?external_source=imdb_id'))
}

type EpisodeRating = {
  cacheAt?: number
  s: number
  e: number
  date?: string
  imdb?: string
  score?: number
  votes?: number
}
type Summary = { rating: number; ratingCount: number }
type Season = {
  number: number
  episodes?: Array<{
    number: number
    season: number
    ids?: { imdb?: string }
    rating?: number
    votes?: number
    first_aired?: string
  }>
}
export function normalizeSeasons(seasons: Season[]): EpisodeRating[] {
  const cacheAt = cacheTime(seasons)
  return seasons.flatMap((s) =>
    (s.episodes ?? [])
      .filter((ep) => s.number > 0 && ep.season === s.number && ep.number > 0)
      .map((ep) => ({
        ...(cacheAt !== undefined ? { cacheAt } : {}),
        e: ep.number,
        s: s.number,
        imdb: ep.ids?.imdb,
        score: ep.rating,
        votes: ep.votes,
        date: ep.first_aired?.slice(0, 10),
      })),
  )
}
// The ID lookup is metadata only. Never read a score from its cached response.
export async function traktId(id: string, series: boolean) {
  const type = series ? 'shows' : 'movies'
  if (!env.TRAKT_CLIENT_ID) return id
  const headers = { 'trakt-api-key': env.TRAKT_CLIENT_ID, 'trakt-api-version': '2' }
  return (
    (await optional(
      cached('trakt-id:' + type + id, 86400000, async () => {
        const row = await json('https://api.trakt.tv/' + type + '/' + id, { headers }, 2400)
        return row?.ids?.imdb === id &&
          typeof row.ids.slug === 'string' &&
          /^[a-z0-9-]+$/.test(row.ids.slug)
          ? (row.ids.slug as string)
          : id
      }),
    )) ?? id
  )
}
// Retry only a known stale batch. Do not amplify a timeout, a quota or an auth failure.
async function recentSeasons(numbers: number[], load: (n: number) => Promise<EpisodeRating[]>) {
  const groups = await Promise.all(numbers.slice(0, 5).map((n) => optional(load(n))))
  return groups.flatMap((rows) => rows ?? [])
}
async function traktRows(id: string, numbers: number[]) {
  if (!env.TRAKT_CLIENT_ID) return []
  const base = 'https://api.trakt.tv/shows/' + (await traktId(id, true)) + '/seasons'
  const headers = { 'trakt-api-key': env.TRAKT_CLIENT_ID, 'trakt-api-version': '2' }
  try {
    const seasons = await liveJson(base + '?extended=episodes,full', { headers }, 5500)
    return normalizeSeasons(seasons)
  } catch (error) {
    if (!(error instanceof StaleResponse)) throw error
    const identifiers = optional(
      error
        .readMetadata()
        .then((data) =>
          Array.isArray(data)
            ? normalizeSeasons(data).map(({ s, e, date, imdb }) => ({ s, e, date, imdb }))
            : [],
        ),
    )
    const recent = await recentSeasons(numbers, async (number) => {
      const episodes = await liveJson(base + '/' + number + '?extended=full', { headers }, 2800)
      return normalizeSeasons(dated([{ number, episodes }], cacheTime(episodes)))
    })
    const replaced = new Set(recent.map(keyOf))
    return [...recent, ...((await identifiers) ?? []).filter((row) => !replaced.has(keyOf(row)))]
  }
}
function seasonScores(data: any, number: number, cacheAt?: number): EpisodeRating[] {
  const rows: EpisodeRating[] = []
  for (const e of data?.episodes ?? []) {
    if (e.season_number !== number || !(e.episode_number > 0)) continue
    rows.push({
      cacheAt,
      s: e.season_number,
      e: e.episode_number,
      date: e.air_date,
      score: e.vote_average,
      votes: e.vote_count,
    })
  }
  return rows
}
async function tmdbRows(id: number, seasons: number[]) {
  if (!hasTmdb || !Number.isSafeInteger(id) || id < 1) return []
  const rows: EpisodeRating[] = []
  const base = 'tv/' + id
  for (let i = 0; i < Math.min(40, seasons.length); i += 20) {
    const batch = seasons.slice(i, i + 20)
    const keys = batch.map((n) => 'season/' + n)
    try {
      const result = await tmdb(base + '?append_to_response=' + keys.join(','), true)
      if (result?.id !== id) break
      for (const n of batch) rows.push(...seasonScores(result['season/' + n], n, cacheTime(result)))
    } catch (error) {
      if (error instanceof StaleResponse && !i) {
        return recentSeasons(batch, async (n) => {
          const result = await tmdb(base + '/season/' + n, true)
          return seasonScores(result, n, cacheTime(result))
        })
      }
      break
    }
  }
  return rows
}
const inRange = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 10
function datesAgree(a?: string, b?: string) {
  if (!a || !b) return true
  return Math.abs(Date.parse(a) - Date.parse(b)) <= 86400000
}
export function matchSeasonRows(episodes: Episode[], rows: EpisodeRating[], source: 'Trakt' | 'TMDB') {
  const map = new Map<string, EpisodeRating | null>()
  for (const row of rows) {
    const key = keyOf(row)
    map.set(key, map.has(key) ? null : row)
  }
  const ids = new Map<string, Episode>()
  const duplicates = new Set<string>()
  for (const ep of episodes) {
    const row = map.get(keyOf(ep))
    if (!row || !datesAgree(ep.date, row.date)) continue
    if (inRange(row.score) && row.votes && row.votes > 0) {
      ep.scores[source] = row.score
      if (row.cacheAt !== undefined) (ep.cacheAt ??= {})[source] = row.cacheAt
    }
    if (row.imdb && /^tt\d{7,10}$/.test(row.imdb)) {
      if (ids.has(row.imdb)) duplicates.add(row.imdb)
      ids.set(row.imdb, ep)
    }
  }
  for (const duplicate of duplicates) ids.delete(duplicate)
  return ids
}
export function batchScores(ids: Map<string, Episode>, result: Record<string, Summary>) {
  for (const [id, ep] of ids) {
    const entry = result[id]
    if (inRange(entry?.rating) && entry?.ratingCount > 0) {
      ep.scores.IMDb = entry.rating
      ep.imdbVotes = entry.ratingCount
    }
  }
}

async function enrichTrakt(episodes: Episode[], id: string, seasons: number[]) {
  const rows = await traktRows(id, seasons)
  for (const [imdbId, ep] of matchSeasonRows(episodes, rows, 'Trakt')) {
    if (imdbId !== id) ep.imdbId = imdbId
  }
}

export async function enrichEpisodes(episodes: Episode[], id: string, tmdbId: number) {
  if (!episodes.length || !/^tt\d+$/.test(id)) return
  const seasons = [...new Set(episodes.map((e) => e.s))].sort((a, b) => b - a)
  await Promise.all([
    optional(enrichTrakt(episodes, id, seasons)),
    optional(
      cached('tmdb-seasons:' + id + ':' + seasons.join(','), 60000, async () => {
        if (!hasTmdb) return []
        const resolved =
          Number.isSafeInteger(tmdbId) && tmdbId > 0 ? tmdbId : (await findTmdb(id))?.tv_results?.[0]?.id
        return tmdbRows(resolved, seasons)
      }),
    ).then((rows) => {
      if (rows) matchSeasonRows(episodes, rows, 'TMDB')
    }),
  ])
}
