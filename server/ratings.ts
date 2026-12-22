import type { Rating, Episode } from '../shared/model.ts'
import { hasTmdb, findTmdb, tmdb, traktId } from './episodes.ts'
import { liveJson as json, optional, graph, escapeQuery as enc, cacheTime, dated } from './network.ts'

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
export const imdbUrl = (id: string) => 'https://www.imdb.com/title/' + id + '/'
// Only enable for an endpoint where the operator has permission to use this schema and data.
export async function imdbGraph(id: string, series: boolean) {
  if (!env.IMDB_GRAPHQL_URL) return
  const url = env.IMDB_GRAPHQL_URL
  const headers: Record<string, string> = env.IMDB_GRAPHQL_TOKEN
    ? { Authorization: 'Bearer ' + env.IMDB_GRAPHQL_TOKEN }
    : {}
  const head = 'ratingsSummary { aggregateRating voteCount }'
  if (!series) {
    const data = await graph(
      url,
      'query WatchPeak($id: ID!) { title(id:$id){ ' + head + ' } }',
      { id },
      headers,
    )
    return dated(data?.title, cacheTime(data))
  }
  const query =
    'query WatchPeak($id: ID!, $after: ID) { title(id:$id){ ' +
    head +
    ' episodes { episodes(first:100, after:$after, sort:{by: EPISODE_THEN_RELEASE, order: ASC}) { pageInfo { hasNextPage endCursor } edges { node { id series { displayableEpisodeNumber { displayableSeason { season } episodeNumber { episodeNumber } } } ' +
    head +
    ' } } } } } }'
  const edges: any[] = []
  let ratingsSummary,
    after: string | null = null
  const start = Date.now()
  for (let page = 0; page < 12 && Date.now() - start < 5500; page++) {
    const result: any = await optional(graph(url, query, { id, after }, headers))
    const title = result?.title
    if (!title) break
    ratingsSummary ??= dated(title.ratingsSummary, cacheTime(result))
    const list = title.episodes?.episodes
    for (const edge of list?.edges ?? []) edges.push(dated(edge, cacheTime(result)))
    if (!list?.pageInfo?.hasNextPage || !list.pageInfo.endCursor || after === list.pageInfo.endCursor)
      break
    after = list.pageInfo.endCursor
  }
  return dated({ ratingsSummary, episodes: { episodes: { edges } } }, cacheTime(ratingsSummary))
}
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
export async function wikidata(id: string, game = false) {
  const prop = game ? 'P1733' : 'P345'
  const root = 'https://www.wikidata.org/w/api.php?format=json&action='
  const found = await json(
    root + 'query&list=search&srsearch=haswbstatement:' + prop + '=' + id,
    {},
    3600,
  )
  if (found.query.search.length !== 1) return []
  const q = found.query.search[0]?.title
  if (!/^Q\d+$/.test(q)) return []
  const page = await json(root + 'wbgetclaims&entity=' + q + '&property=P444', {}, 3600)
  return wikiScores(page.claims.P444 ?? [], q, game)
}
export function wikiScores(rows: any[], q: string, game = false) {
  const result: (Rating | undefined)[] = []
  for (const r of rows
    .filter((r) => r.rank !== 'deprecated')
    .sort((a, b) => voteDate(b).localeCompare(voteDate(a)))) {
    const source = r.qualifiers?.P447?.[0]?.datavalue?.value?.id
    const parts = /^([\d.,]+)(%|\/(?:10|100|5))$/.exec(r.mainsnak.datavalue?.value)
    if (!parts) continue
    const name: Record<string, string> = game
      ? {
          Q21039459: 'OpenCritic',
          Q2366665: 'Gameblog',
          Q131917281: 'CriticDB',
          Q117190337: 'Kritikanstvo',
          Q150248: 'Metacritic',
        }
      : {
          Q105584: 'Rotten Tomatoes',
          Q150248: 'Metacritic',
          Q37312: 'IMDb',
        }
    if (!name[source] || source === 'Q37312') continue
    if (
      game &&
      r.qualifiers?.P400?.length &&
      !r.qualifiers.P400.some((p: any) => ['Q1406', 'Q16338'].includes(p.datavalue?.value?.id))
    )
      continue
    if (game && parts[2] === '%') continue
    const isPct = parts[2] === '%'
    result.push(
      rating(
        name[source],
        'Wikidata' + (voteDate(r) ? ' · ' + voteDate(r).slice(1, 11) : ''),
        'https://www.wikidata.org/wiki/' + q + '#P444',
        parts[1].replace(',', '.'),
        isPct ? 100 : Number(parts[2].slice(1)),
        undefined,
        isPct,
      ),
    )
  }
  return unique(result)
}
function voteDate(r: any): string {
  return r.qualifiers?.P585?.[0]?.datavalue?.value?.time ?? ''
}
export function omdbScores(d: any, id: string) {
  const out = [
    rating(
      'IMDb',
      'OMDb',
      imdbUrl(id),
      d.imdbRating,
      10,
      Number(d.imdbVotes?.replaceAll(',', '')) || undefined,
    ),
    rating('Metacritic', 'OMDb', imdbUrl(id) + 'criticreviews/', d.Metascore, 100),
  ]
  const pct = d.Ratings?.find((r: any) => r.Source === 'Rotten Tomatoes')?.Value
  if (pct?.endsWith('%'))
    out.push(
      rating(
        'Rotten Tomatoes',
        'OMDb',
        imdbUrl(id) + 'criticreviews/',
        pct.slice(0, -1),
        100,
        undefined,
        true,
      ),
    )
  return out
}
export function mdbScores(d: any, id: string) {
  const names: Record<string, string> = {
    imdb: 'IMDb',
    tmdb: 'TMDB',
    trakt: 'Trakt',
    metacritic: 'Metacritic',
    tomatoes: 'Rotten Tomatoes',
    popcorn: 'Popcornmeter',
    letterboxd: 'Letterboxd',
    rogerebert: 'Roger Ebert',
    metacriticuser: 'Metacritic utilisateurs',
    myanimelist: 'MyAnimeList',
    anilist: 'AniList',
    simkl: 'Simkl',
  }
  return (d.ratings ?? []).map((r: any) =>
    names[r.source]
      ? rating(
          names[r.source],
          'MDBList',
          'https://mdblist.com/' + (d.mediatype === 'movie' ? 'movie' : 'show') + '/' + id,
          r.score,
          100,
          r.votes || undefined,
          ['popcorn', 'tomatoes'].includes(r.source),
        )
      : undefined,
  )
}
export async function moreScores(id: string, series: boolean) {
  const type = series ? 'show' : 'movie'
  const jobs: Promise<(Rating | undefined)[]>[] = []
  // The standard OMDb and MDBList payloads don't establish the age of each individual source.
  if (hasTmdb)
    jobs.push(
      findTmdb(id).then(async (d) => {
        const key = (series ? d.tv_results : d.movie_results)?.[0]?.id
        if (!Number.isSafeInteger(key) || key <= 0) return []
        const v = await tmdb((series ? 'tv/' : 'movie/') + key + '?language=fr-FR', true)
        return v?.id === key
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
        .then((slug) =>
          json('https://api.trakt.tv/' + type + 's/' + slug + '/ratings', {
            headers: { 'trakt-api-key': env.TRAKT_CLIENT_ID!, 'trakt-api-version': '2' },
          }),
        )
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
  const jobs: Promise<(Rating | undefined)[]>[] = []

  // Use platform IDs to avoid mixing editions or identically named games.
  if (env.IGDB_CLIENT_ID && (env.IGDB_CLIENT_SECRET || env.IGDB_TOKEN)) {
    const client = env.IGDB_CLIENT_ID
    jobs.push(
      gameToken()
        .then((token) =>
          json('https://api.igdb.com/v4/external_games', {
            method: 'POST',
            headers: {
              'Client-ID': client,
              Authorization: 'Bearer ' + token,
              'Content-Type': 'text/plain',
            },
            body:
              'fields game.url,game.rating,game.rating_count,game.aggregated_rating,game.aggregated_rating_count; where external_game_source = 1 & uid = "' +
              steam +
              '"; limit 1;',
          }),
        )
        .then((d) => {
          const g = d[0]?.game
          return g
            ? [
                liveRating(d, 'IGDB', 'IGDB', g.url, g.rating, 100, g.rating_count),
                liveRating(
                  d,
                  'IGDB presse',
                  'IGDB',
                  g.url,
                  g.aggregated_rating,
                  100,
                  g.aggregated_rating_count,
                ),
              ]
            : []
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
  if (env.RAWG_KEY && map[steam])
    jobs.push(
      json('https://api.rawg.io/api/games/' + map[steam] + '?key=' + enc(env.RAWG_KEY)).then((d) => [
        liveRating(d, 'RAWG', 'RAWG', 'https://rawg.io/games/' + d.slug, d.rating, 5, d.ratings_count),
      ]),
    )
  return (await Promise.all(jobs.map(optional))).flat()
}
