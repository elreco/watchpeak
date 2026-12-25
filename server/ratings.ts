import { igdbGame } from './igdb.ts'
import { allocineFeed } from './partners.ts'
import { reserveRawg } from './rawg-budget.ts'
import { validCount, type Rating, type Episode } from '../shared/model.ts'
import { hasTmdb, tmdbTitle, traktId, traktHeaders } from './screen.ts'
import { liveJson as json, optional, escapeQuery as enc, cacheTime, shouldRecheck } from './network.ts'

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
    count: validCount(count) ? count : undefined,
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
  const total = bins.reduce((sum, n) => sum + n, 0)
  return validCount(total) ? { ...r, distribution: bins, count: r.count ?? total } : r
}
// Count scored entries only. Watch-list size, popularity and follower counts
// aren't votes. A partial histogram cannot be used to infer a total.
export function animeDistribution(r: Rating | undefined, values: unknown) {
  if (!r || !values || typeof values !== 'object') return r
  const bins: Record<number, number> = {}
  if (r.source === 'AniList' && Array.isArray(values)) {
    if (values.length !== 10) return r
    for (const entry of values) {
      const score = entry?.score
      if (
        !Number.isInteger(score) ||
        score < 10 ||
        score > 100 ||
        score % 10 ||
        Object.hasOwn(bins, score / 10)
      )
        return r
      bins[score / 10] = entry.amount
    }
  } else if (r.source === 'Kitsu' && !Array.isArray(values)) {
    // Kitsu's 2..20 scale uses half points. The 8 bucket contains 8 and 8.5.
    for (let k = 2; k <= 20; k++) {
      const raw = (values as Record<number, unknown>)[k]
      const amount = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw
      if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) return r
      const slot = Math.floor(k / 2)
      bins[slot] = (bins[slot] ?? 0) + amount
    }
  }
  return withDistribution(r, bins)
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
  if (env.ALLOCINE_RATINGS_DIR || env.ALLOCINE_FEED_URL || env.ALLOCINE_DIRECT === '1')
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
          const direct = await json(base + '/ratings', { headers })
          if (!shouldRecheck(direct)) return direct
          const full = await optional(json(base + '?extended=full', { headers }, 2800))
          if (
            full?.ids?.imdb !== id ||
            !Number.isFinite(full.rating) ||
            full.rating <= 0 ||
            full.rating > 10 ||
            !(full.votes > 0) ||
            (cacheTime(full) ?? Date.now()) <= cacheTime(direct)!
          )
            return direct
          return full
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
export async function moreGameScores(steam: string) {
  if (!/^[1-9]\d{0,9}$/.test(steam)) return []
  const jobs: Promise<(Rating | undefined)[]>[] = []

  if (env.IGDB_CLIENT_ID && (env.IGDB_CLIENT_SECRET || env.IGDB_TOKEN)) {
    jobs.push(
      igdbGame(steam).then((g) => {
        if (!g) return []
        const score = (name: string, value?: number, votes?: number) =>
          votes && Number.isSafeInteger(votes) && votes > 0 && Number.isFinite(value)
            ? liveRating(g, name, 'IGDB', g.url, value, 100, votes)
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
