import { detailCacheMs } from '../shared/freshness.ts'
import { localMovies } from './movie-index.ts'
import type { Card, CastMember } from '../shared/model.ts'
import { cached, escapeQuery as enc, json, optional } from './network.ts'

const env = process.env
const imdbPattern = /^tt\d{7,10}$/
const positiveId = (id: unknown): id is number =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0
export const hasTmdb = !!(env.TMDB_TOKEN || env.TMDB_API_KEY)
export function tmdb(path: string, ratings = false) {
  const addr = new URL('https://api.themoviedb.org/3/' + path)
  if (!env.TMDB_TOKEN && env.TMDB_API_KEY) addr.searchParams.set('api_key', env.TMDB_API_KEY)
  return json(
    addr.href,
    { redirect: 'error', headers: env.TMDB_TOKEN ? { Authorization: 'Bearer ' + env.TMDB_TOKEN } : {} },
    3800,
    ratings,
  )
}
export function tmdbImage(path?: string, size: 'w342' | 'w500' | 'w1280' = 'w500') {
  if (typeof path === 'string' && /^\/[a-zA-Z0-9_-]+\.(?:jpg|png|webp)$/.test(path))
    return 'https://image.tmdb.org/t/p/' + size + path
}

export function castMembers(rows: unknown): CastMember[] {
  const members: CastMember[] = []
  if (Array.isArray(rows))
    for (const row of rows) {
      if (
        !positiveId(row?.id) ||
        row.id > 999999999 ||
        row.adult ||
        typeof row.name !== 'string' ||
        !row.name.trim() ||
        members.some((m) => m.id === row.id)
      )
        continue
      members.push({
        id: row.id,
        name: row.name.trim(),
        photo: tmdbImage(row.profile_path, 'w342'),
        role: typeof row.character === 'string' ? row.character : undefined,
      })
      if (members.length === 6) break
    }
  return members
}

// Both the title card and the rating adapter consume a single verified detail request.
// The find endpoint supplies metadata only. Its vote_average is never used.
export async function tmdbTitle(id: string, series: boolean) {
  if (!hasTmdb || !imdbPattern.test(id)) return
  const type = series ? 'tv' : 'movie'
  return cached('tmdb-title:' + type + id, detailCacheMs, async () => {
    const result = await tmdb('find/' + id + '?external_source=imdb_id&language=fr-FR')
    const rows = series ? result?.tv_results : result?.movie_results
    if (!Array.isArray(rows) || rows.length !== 1 || !positiveId(rows[0]?.id)) return
    const key = rows[0].id
    // Validate the reverse mapping on the same response that carries the votes.
    const detail = await optional(
      tmdb(type + '/' + key + '?language=fr-FR&append_to_response=external_ids,credits', true),
    )
    const ids = [detail?.imdb_id, detail?.external_ids?.imdb_id]
    if (detail && (detail.id !== key || ids.some((value) => value && value !== id))) return
    const metadata = detail ?? rows[0]
    const cast = castMembers(detail?.credits?.cast)
    // Keep the original object's rating timestamp but don't cache the full crew.
    if (detail) delete detail.credits
    return { key, metadata, detail, cast }
  })
}

export function traktHeaders() {
  return { 'trakt-api-key': env.TRAKT_CLIENT_ID!, 'trakt-api-version': '2' }
}
export async function traktTitle(id: string, series: boolean) {
  if (!env.TRAKT_CLIENT_ID || !imdbPattern.test(id)) return
  const type = series ? 'shows' : 'movies'
  return cached('trakt-id:' + type + id, 86400000, async () => {
    const row = await json(
      'https://api.trakt.tv/' + type + '/' + id,
      { headers: traktHeaders(), redirect: 'error' },
      2400,
    )
    if (row?.ids?.imdb !== id) return
    const slug =
      typeof row.ids.slug === 'string' && /^[a-z0-9-]+$/.test(row.ids.slug) ? row.ids.slug : id
    return {
      slug,
      name: typeof row.title === 'string' ? row.title : undefined,
      year: positiveId(row.year) ? String(row.year) : undefined,
    }
  })
}
export async function traktId(id: string, series: boolean) {
  return (await optional(traktTitle(id, series)))?.slug ?? id
}

// Trakt returns IMDb and TMDB identifiers together. Join only on exact IDs.
// If a film is missing from Trakt, resolve at most three TMDB results per search.
export async function movieSearch(query: string): Promise<Card[]> {
  const term = enc(query)
  const [results, trakt] = await Promise.all([
    hasTmdb
      ? optional(tmdb('search/movie?include_adult=false&language=fr-FR&query=' + term))
      : undefined,
    env.TRAKT_CLIENT_ID
      ? optional(
          json(
            'https://api.trakt.tv/search/movie?limit=7&query=' + term,
            { headers: traktHeaders(), redirect: 'error' },
            3200,
          ),
        )
      : undefined,
  ])
  const movies = Array.isArray(trakt)
    ? trakt.map((x) => x?.movie).filter((m) => m?.title && imdbPattern.test(m.ids?.imdb))
    : []
  const ids = new Map<number, string | null>()
  for (const m of movies) {
    const key = m.ids.tmdb
    if (positiveId(key)) ids.set(key, ids.has(key) && ids.get(key) !== m.ids.imdb ? null : m.ids.imdb)
  }
  const matches = Array.isArray(results?.results)
    ? results.results.filter((m: any) => positiveId(m?.id) && m.title && !m.adult).slice(0, 7)
    : []
  const missing = matches.filter((m: any) => !ids.has(m.id)).slice(0, movies.length ? 1 : 3)
  await Promise.all(
    missing.map(async (m: any) => {
      const row = await optional(
        cached('movie-external:' + m.id, 86400000, () => tmdb('movie/' + m.id + '/external_ids')),
      )
      if (row?.id === m.id && imdbPattern.test(row.imdb_id)) ids.set(m.id, row.imdb_id)
    }),
  )
  const cards = new Map<string, Card>()
  for (const m of matches) {
    const imdb = ids.get(m.id)
    if (imdb)
      cards.set(imdb, {
        kind: 'movie',
        name: m.title,
        originalName: m.original_title,
        year: m.release_date?.slice(0, 4) || '',
        poster: tmdbImage(m.poster_path, 'w342'),
        id: 'movie-' + imdb,
      })
  }
  for (const m of movies) {
    const id = m.ids.imdb
    if (!cards.has(id) && ids.get(m.ids.tmdb) !== null)
      cards.set(id, { kind: 'movie', name: m.title, year: String(m.year || ''), id: 'movie-' + id })
  }
  return cards.size ? [...cards.values()].slice(0, 7) : localMovies(query)
}
