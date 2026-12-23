import { allocineFeed } from './partners.ts'
import { reserveRawg } from './rawg-budget.ts'
import type { Rating, Episode } from '../shared/model.ts'
import { hasTmdb, tmdbTitle, traktId, traktHeaders } from './screen.ts'
import { liveJson as json, optional, escapeQuery as enc, cacheTime, StaleResponse } from './network.ts'

export function rating(
  source: string,
  via: string,
  url: string,
  n: unknown,
  base = 10,
  count?: number,
  positive = false,
): Rating | undefined {
  const v = Number(n)
  if (n == null || n === '' || !Number.isFinite(v) || v < 0 || v > base || count === 0) return
  return {
    source,
    via,
    url,
    value: (v * 10) / base,
    raw: positive ? Number(v.toFixed(1)) + ' %' : Number(v.toFixed(2)) + '/' + base,
    count,
    positive,
  }
}
export function liveRating(payload: unknown, ...args: Parameters<typeof rating>) {
  const score = rating(...args)
  const cacheAt = cacheTime(payload)
  return score && cacheAt !== undefined ? { ...score, cacheAt } : score
}
export function withDistribution(r: Rating | undefined, distribution: unknown) {
  if (!r || !distribution || typeof distribution !== 'object' || Array.isArray(distribution)) return r
  const bins = Array.from(
    { length: 10 },
    (_, i) => (distribution as Record<string, number>)[String(i + 1)],
  )
  if (!bins.every((n) => Number.isSafeInteger(n) && n >= 0) || !bins.some((n) => n > 0)) return r
  return { ...r, distribution: bins }
}
export const unique = (list: (Rating | undefined)[]) => {
  const scores = new Map<string, Rating>()
  for (const item of list) if (item && !scores.has(item.source)) scores.set(item.source, item)
  return [...scores.values()]
}
const env = process.env
export function attachEpisodes(
  episodes: Episode[],
  rows: any[],
  name: string,
  extract: (row: any) => [number, number, number],
) {
  const index = new Map(episodes.map((ep) => [ep.s + 'x' + ep.e, ep]))
  for (const row of rows) {
    const [s, e, n] = extract(row)
    const ep = index.get(s + 'x' + e)
    if (ep && n > 0 && n <= 10) {
      ep.scores[name] = n
      const time = cacheTime(row)
      if (time !== undefined) (ep.cacheAt ??= {})[name] = time
    }
  }
}
export async function moreScores(id: string, series: boolean) {
  const type = series ? 'show' : 'movie'
  const jobs: Promise<(Rating | undefined)[]>[] = []
  if (env.ALLOCINE_RATINGS_DIR || env.ALLOCINE_FEED_URL)
    jobs.push(
      allocineFeed(id, series).then((rows) =>
        rows.map((row) => liveRating(row, row.source, 'AlloCiné', row.url, row.value, 5, row.count)),
      ),
    )
  if (hasTmdb)
    jobs.push(
      tmdbTitle(id, series).then((result) => {
        const v = result?.detail
        return v && v.vote_count > 0
          ? [
              liveRating(
                v,
                'TMDB',
                'TMDB',
                'https://www.themoviedb.org/' + (series ? 'tv/' : 'movie/') + v.id,
                v.vote_average,
                10,
                v.vote_count,
              ),
            ]
          : []
      }),
    )
  if (env.TRAKT_CLIENT_ID)
    jobs.push(
      traktId(id, series)
        .then(async (slug) => {
          const base = 'https://api.trakt.tv/' + type + 's/' + slug
          const headers = traktHeaders()
          try {
            return await json(base + '/ratings', { headers })
          } catch (error) {
            if (!(error instanceof StaleResponse)) throw error
            const full = await json(base + '?extended=full', { headers }, 2800)
            if (full?.ids?.imdb !== id) throw Error('Titre Trakt différent')
            return full
          }
        })
        .then((d) => [
          withDistribution(
            liveRating(d, 'Trakt', 'Trakt', 'https://trakt.tv/search/imdb/' + id, d.rating, 10, d.votes),
            d.distribution,
          ),
        ]),
    )

  return (await Promise.all(jobs.map(optional))).flat()
}
// Client credentials stay on the server. Share a token request across concurrent titles.
let twitchToken: { value: string; expires: number } | undefined
let renewing: Promise<string> | undefined
async function gameToken() {
  if (!env.IGDB_CLIENT_SECRET || !env.IGDB_CLIENT_ID) return env.IGDB_TOKEN
  if (twitchToken && twitchToken.expires > Date.now()) return twitchToken.value
  return (renewing ??= json(
    'https://id.twitch.tv/oauth2/token',
    {
      method: 'POST',
      redirect: 'error',
      body: new URLSearchParams({
        client_id: env.IGDB_CLIENT_ID,
        client_secret: env.IGDB_CLIENT_SECRET,
        grant_type: 'client_credentials',
      }),
    },
    3200,
  )
    .then((r) => {
      if (!r.access_token || !(r.expires_in > 0)) throw Error('IGDB indisponible')
      twitchToken = {
        value: String(r.access_token),
        expires: Date.now() + Math.max(0, r.expires_in - 300) * 1000,
      }
      return twitchToken.value
    })
    .finally(() => {
      renewing = undefined
    }))
}
export async function moreGameScores(steam: string) {
  if (!/^[1-9]\d{0,9}$/.test(steam)) return []
  const jobs: Promise<(Rating | undefined)[]>[] = []

  // Use platform IDs to avoid mixing editions or identically named games.
  if (env.IGDB_CLIENT_ID && (env.IGDB_CLIENT_SECRET || env.IGDB_TOKEN)) {
    const client = env.IGDB_CLIENT_ID
    jobs.push(
      gameToken()
        .then((token) =>
          json('https://api.igdb.com/v4/external_games', {
            method: 'POST',
            redirect: 'error',
            headers: {
              'Client-ID': client,
              Authorization: 'Bearer ' + token,
              'Content-Type': 'text/plain',
            },
            body:
              'fields uid,external_game_source,game.url,game.rating,game.rating_count,game.aggregated_rating,game.aggregated_rating_count; where external_game_source = 1 & uid = "' +
              steam +
              '"; limit 2;',
          }),
        )
        .then((d) => {
          if (
            !Array.isArray(d) ||
            d.length !== 1 ||
            d[0]?.uid !== steam ||
            d[0].external_game_source !== 1
          )
            return []
          const g = d[0].game
          if (!/^https:\/\/(?:www\.)?igdb\.com\/games\/[a-z0-9-]+\/?$/.test(g?.url)) return []
          const score = (name: string, value: number, votes: number) =>
            Number.isSafeInteger(votes) && votes > 0
              ? liveRating(d, name, 'IGDB', g.url, value, 100, votes)
              : undefined
          return [
            score('IGDB', g.rating, g.rating_count),
            score('IGDB presse', g.aggregated_rating, g.aggregated_rating_count),
          ]
        }),
    )
  }
  const map: Record<string, string> = {
    '1030300': 'hollow-knight-silksong',
    '1903340': 'clair-obscur-expedition-33',
    '1245620': 'elden-ring',
    '1086940': 'baldurs-gate-3',
    '1091500': 'cyberpunk-2077',
    '292030': 'the-witcher-3-wild-hunt',
    '1145360': 'hades-2018',
    '1174180': 'red-dead-redemption-2',
  }
  const slug = map[steam]
  if (env.RAWG_KEY && slug && reserveRawg())
    jobs.push(
      json('https://api.rawg.io/api/games/' + slug + '?key=' + enc(env.RAWG_KEY), {
        redirect: 'error',
      }).then((d) =>
        d?.slug === slug && Number.isSafeInteger(d.ratings_count) && d.ratings_count > 0
          ? [
              liveRating(
                d,
                'RAWG',
                'RAWG',
                'https://rawg.io/games/' + slug,
                d.rating,
                5,
                d.ratings_count,
              ),
            ]
          : [],
      ),
    )
  return (await Promise.all(jobs.map(optional))).flat()
}
