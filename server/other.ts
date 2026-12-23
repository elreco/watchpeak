import { attachImdb, imdbGraph } from './partners.ts'
import { enrichEpisodes } from './episodes.ts'
import { animeShows } from './crosswalk.ts'
import { type Card, type Title, type Episode } from '../shared/model.ts'
import { json, liveJson, optional, escapeQuery as enc, graph, cacheTime } from './network.ts'
import { liveRating, unique, moreGameScores } from './ratings.ts'
const store = 'https://store.steampowered.com/'
const steamApi = 'https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?input_json='
const ani = 'https://graphql.anilist.co'
export async function gameSearch(q: string): Promise<Card[]> {
  const d = await json(store + 'api/storesearch/?term=' + enc(q) + '&l=french&cc=FR', {}, 3200)
  return d.items
    .filter((g: any) => g.type === 'app')
    .slice(0, 6)
    .map((g: any) => ({
      id: 'game-' + g.id,
      kind: 'game',
      name: g.name,
      year: '',
      poster: g.tiny_image,
    }))
}
export async function game(id: string): Promise<Title> {
  const key = id.split('-')[1],
    url = store + 'app/' + key
  const [data, reviews, extra] = await Promise.all([
    json(store + 'api/appdetails?l=french&appids=' + key),
    optional(
      liveJson(
        steamApi +
          enc(
            JSON.stringify({ appid: Number(key), language: 'all', num_per_page: 1, purchase_type: 1 }),
          ),
      ),
    ),
    moreGameScores(key),
  ])
  const g = data[key]?.data,
    r = reviews?.response?.query_summary
  if (!g) throw Error('Jeu introuvable')
  const ratings = unique([
    liveRating(
      reviews,
      'Steam',
      'Steam',
      url,
      (r?.total_positive * 100) / r?.total_reviews,
      100,
      r?.total_reviews,
      true,
    ),

    ...extra,
  ])
  return {
    id,
    kind: 'game',
    name: g.name,
    year: g.release_date?.date?.match(/\d{4}/)?.[0] ?? '',
    poster: g.header_image,
    background: g.screenshots?.[0]?.path_full ?? g.background_raw,
    episodes: [],
    genres: (g.genres ?? []).map((a: any) => a.description),
    ratings,
    fetchedAt: new Date().toISOString(),
  }
}
const animeCard = (a: any): Card => ({
  kind: 'anime',
  id: 'anime-' + a.idMal,
  year: String(a.startDate?.year || ''),
  name: a.title.english || a.title.romaji,
  poster: a.coverImage?.large,
})
const basics = 'id idMal startDate { year } title { english romaji } coverImage { large }'
export async function animeSearch(q: string): Promise<Card[]> {
  const data = await graph(
    ani,
    'query($q:String){Page(perPage:7){media(search:$q,type:ANIME,isAdult:false){' + basics + '}}}',
    { q },
  )
  return data.Page.media.filter((a: any) => a.idMal).map(animeCard)
}
async function jikanEpisodes(key: string) {
  const episodes: Episode[] = []
  for (let page = 1; page <= 10; page++) {
    const result = await optional(
      json('https://api.jikan.moe/v4/anime/' + key + '/episodes?page=' + page, {}, 3200),
    )
    if (!result?.data) break
    for (const a of result.data)
      episodes.push({
        s: 1,
        e: a.mal_id,
        name: a.title,
        date: a.aired?.slice(0, 10),
        scores: {},
      })
    if (!result.pagination?.has_next_page) break
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  return episodes
}
async function animeFallback(key: string) {
  const known = animeShows[key]
  if (!known) return []
  const data = await liveJson('https://api.tvmaze.com/shows/' + known[0] + '/episodes')
  const eps = data.filter((e: any) => e.season === 1 && e.number > 0)
  if (eps.length !== known[1]) return []
  const cacheAt = cacheTime(data)
  return eps.map((a: any): Episode => ({
    s: 1,
    e: a.number,
    name: a.name,
    date: a.airdate,
    image: a.image?.medium,
    minutes: a.runtime,
    scores: a.rating?.average ? { TVmaze: a.rating.average } : {},
    cacheAt: cacheAt !== undefined && a.rating?.average ? { TVmaze: cacheAt } : undefined,
  }))
}
export async function anime(id: string): Promise<Title> {
  const key = id.split('-')[1]
  const [d, mal, kitsu, episodes, tv, officialMal] = await Promise.all([
    optional(
      graph(
        ani,
        'query($id:Int){Media(idMal:$id,type:ANIME,isAdult:false){' +
          basics +
          ' bannerImage averageScore genres duration episodes}}',
        { id: Number(key) },
      ),
    ),
    optional(json('https://api.jikan.moe/v4/anime/' + key, {}, 3200)),
    optional(
      liveJson(
        'https://kitsu.app/api/edge/mappings?filter[externalSite]=myanimelist%2Fanime&filter[externalId]=' +
          key +
          '&include=item',
        { headers: { Accept: 'application/vnd.api+json' } },
      ),
    ),
    jikanEpisodes(key),
    optional(animeFallback(key)),
    process.env.MAL_CLIENT_ID
      ? optional(
          liveJson(
            'https://api.myanimelist.net/v2/anime/' + key + '?fields=mean,num_scoring_users',
            { headers: { 'X-MAL-CLIENT-ID': process.env.MAL_CLIENT_ID } },
            3400,
          ),
        )
      : undefined,
  ])
  if (tv?.length) {
    const mapped = new Map(episodes.map((e) => [e.e, e]))
    for (const row of tv) {
      const match = mapped.get(row.e)
      if (match) {
        Object.assign(match.scores, row.scores)
        match.cacheAt = row.cacheAt
        match.image = row.image
      } else episodes.push(row)
    }
    episodes.sort((a, b) => a.e - b.e)
  }
  let imdbSeriesId: string | undefined
  if (tv?.length && animeShows[key]) {
    const show = await optional(json('https://api.tvmaze.com/shows/' + animeShows[key][0], {}, 2200))
    const id = show?.externals?.imdb
    if (typeof id === 'string' && /^tt\d{7,10}$/.test(id)) {
      imdbSeriesId = id
      // The title on MAL is a specific season, not the complete IMDb series.
      const [, imdb] = await Promise.all([
        enrichEpisodes(episodes, id, NaN),
        optional(imdbGraph(id, true)),
      ])
      if (imdb) attachImdb(episodes, imdb.episodes)
    }
  }
  const a = d?.Media,
    k = kitsu?.included?.find((x: any) => x.type === 'anime'),
    m = mal?.data
  if (!a && !m && !k) throw Error('Animé indisponible')
  const ratings = unique([
    liveRating(d, 'AniList', 'AniList', 'https://anilist.co/anime/' + a?.id, a?.averageScore, 100),
    officialMal?.id === Number(key) && officialMal.num_scoring_users > 0
      ? liveRating(
          officialMal,
          'MyAnimeList',
          'MyAnimeList',
          'https://myanimelist.net/anime/' + key,
          officialMal.mean,
          10,
          officialMal.num_scoring_users,
        )
      : undefined,
    liveRating(
      kitsu,
      'Kitsu',
      'Kitsu',
      'https://kitsu.app/anime/' + k?.id,
      k?.attributes?.averageRating,
      100,
    ),
  ])
  const props: Card = a
    ? animeCard(a)
    : {
        kind: 'anime',
        id,
        name: m?.title ?? k.attributes.canonicalTitle,
        year: String(m?.year ?? k?.attributes.startDate?.slice(0, 4) ?? ''),
        poster: m?.images?.jpg?.large_image_url ?? k?.attributes.posterImage?.medium,
      }
  return {
    ...props,
    id,
    imdbSeriesId,
    background: a?.bannerImage || k?.attributes.coverImage?.original,
    genres: a?.genres || m?.genres?.map((g: any) => g.name) || [],
    episodes,
    ratings,
    runtime: a?.duration ? a.duration + ' min' : undefined,
    fetchedAt: new Date().toISOString(),
  }
}
