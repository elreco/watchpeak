import { detailCacheMs } from '../shared/freshness.ts'
import { type Episode, keyOf } from '../shared/model.ts'
import { liveJson, optional, cached, cacheTime, dated, StaleResponse } from './network.ts'

import { hasTmdb, tmdb, tmdbTitle, traktId, traktHeaders } from './screen.ts'

const env = process.env
type EpisodeRating = {
  cacheAt?: number
  s: number
  e: number
  date?: string
  imdb?: string
  name?: string
  score?: number
  votes?: number
}
type Summary = { rating: number; ratingCount: number }
type Season = {
  number: number
  episodes?: Array<{
    number: number
    season: number
    title?: string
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
        ...(ep.title ? { name: ep.title } : {}),
        score: ep.rating,
        votes: ep.votes,
        date: ep.first_aired?.slice(0, 10),
      })),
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
  const headers = traktHeaders()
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
            ? normalizeSeasons(data).map(({ s, e, date, imdb, name }) => ({ s, e, date, imdb, name }))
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
      name: e.name,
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
      const result = await tmdb(base + '?append_to_response=' + keys.join(',') + '&language=fr-FR', true)
      if (result?.id !== id) break
      for (const n of batch) rows.push(...seasonScores(result['season/' + n], n, cacheTime(result)))
    } catch (error) {
      if (error instanceof StaleResponse && !i) {
        return recentSeasons(batch, async (n) => {
          const result = await tmdb(base + '/season/' + n + '?language=fr-FR', true)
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

function applyTrakt(episodes: Episode[], id: string, rows: EpisodeRating[]) {
  for (const [imdbId, ep] of matchSeasonRows(episodes, rows, 'Trakt')) {
    if (imdbId !== id) ep.imdbId = imdbId
  }
}

// If TVmaze is unavailable, materialise only episodes actually listed by a direct provider.
export async function enrichEpisodes(
  episodes: Episode[],
  id: string,
  tmdbId: number,
  fallbackSeasons: number[] = [],
) {
  if (!/^tt\d{7,10}$/.test(id)) return
  const seasons = [
    ...new Set(
      episodes.length
        ? episodes.map((e) => e.s)
        : fallbackSeasons.filter((n) => Number.isSafeInteger(n) && n > 0),
    ),
  ].sort((a, b) => b - a)
  const [trakt, tmdbEpisodes] = await Promise.all([
    optional(traktRows(id, seasons)),
    optional(
      cached('tmdb-seasons:' + id + ':' + seasons.join(','), detailCacheMs, async () => {
        if (!hasTmdb || !seasons.length) return []
        const resolved =
          Number.isSafeInteger(tmdbId) && tmdbId > 0 ? tmdbId : (await tmdbTitle(id, true))?.key
        return tmdbRows(resolved, seasons)
      }),
    ),
  ])
  if (!episodes.length) {
    const source = trakt?.length ? trakt : (tmdbEpisodes ?? [])
    const index = new Map<string, Episode | null>()
    for (const row of source) {
      if (!Number.isSafeInteger(row.s) || !Number.isSafeInteger(row.e) || row.s < 1 || row.e < 1)
        continue
      const k = keyOf(row)
      index.set(
        k,
        index.has(k)
          ? null
          : {
              s: row.s,
              e: row.e,
              date: row.date,
              name: row.name || 'S' + row.s + ' E' + row.e,
              scores: {},
            },
      )
    }
    for (const ep of index.values()) if (ep) episodes.push(ep)
    episodes.sort((a, b) => a.s - b.s || a.e - b.e)
  }
  if (trakt) applyTrakt(episodes, id, trakt)
  if (tmdbEpisodes) matchSeasonRows(episodes, tmdbEpisodes, 'TMDB')
}
