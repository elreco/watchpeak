import { mappedAnime, kitsuMapping, kitsuEpisodes, episodeList, kitsuSearch } from './kitsu.ts'
import { attachImdb, imdbGraph } from './partners.ts'
import { metacriticGame, steamMetacriticSlug } from './metacritic.ts'
import { tvmazeEpisode, tvmazeVotes } from './tvmaze.ts'
import { enrichEpisodes } from './episodes.ts'
import { animeShows } from './crosswalk.ts'
import { type Card, type Title, type Episode } from '../shared/model.ts'
import { json, liveJson, optional, escapeQuery as enc, graph, cacheTime } from './network.ts'
import { animeDistribution, liveRating, unique, moreGameScores } from './ratings.ts'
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
  const details = json(store + 'api/appdetails?l=french&appids=' + key).then((data) => {
    const g = data[key]?.data
    const matches = g?.steam_appid == null || String(g.steam_appid) === key
    return { g, metacriticSlug: matches ? steamMetacriticSlug(g) : undefined }
  })
  const [{ g, metacriticSlug }, reviews, extra, meta] = await Promise.all([
    details,
    optional(
      liveJson(
        steamApi +
          enc(
            JSON.stringify({ appid: Number(key), language: 'all', num_per_page: 1, purchase_type: 1 }),
          ),
      ),
    ),
    moreGameScores(key),
    optional(details.then(({ metacriticSlug }) => metacriticGame(metacriticSlug))),
  ])
  const r = reviews?.response?.query_summary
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
    meta && liveRating(meta, 'Metacritic', 'Metacritic · PC', meta.url, meta.score, 10, meta.count),
  ])
  return {
    id,
    kind: 'game',
    metacriticSlug,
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
  const data = await optional(
    graph(
      ani,
      'query($q:String){Page(perPage:7){media(search:$q,type:ANIME,isAdult:false){' + basics + '}}}',
      { q },
    ),
  )
  const matches = data?.Page?.media?.filter((a: any) => a.idMal && a.title).map(animeCard)
  return matches?.length ? matches : kitsuSearch(q)
}
async function animeFallback(key: string) {
  const known = animeShows[key]
  if (!known) return []
  const data = await liveJson('https://api.tvmaze.com/shows/' + known[0] + '/episodes')
  const eps = data
    .filter((e: any) => e.season === 1 && e.number > 0)
    .sort((a: any, b: any) => a.number - b.number)
  if (eps.length !== known[1] || !eps.every((e: any, i: number) => e.number === i + 1)) return []
  const cacheAt = cacheTime(data)
  return eps.map((a: any): Episode => tvmazeEpisode(a, cacheAt))
}
export async function anime(id: string): Promise<Title> {
  const key = id.split('-')[1]
  const [d, kitsu, tv, officialMal] = await Promise.all([
    optional(
      graph(
        ani,
        'query($id:Int){Media(idMal:$id,type:ANIME,isAdult:false){' +
          basics +
          ' bannerImage averageScore stats { scoreDistribution { score amount } } genres duration episodes status format nextAiringEpisode { episode } }}',
        { id: Number(key) },
      ),
    ),
    optional(kitsuMapping(key)),
    optional(animeFallback(key)),
    process.env.MAL_CLIENT_ID
      ? optional(
          liveJson(
            'https://api.myanimelist.net/v2/anime/' +
              key +
              '?fields=mean,num_scoring_users,start_date,main_picture,genres,num_episodes,status,media_type',
            { redirect: 'error', headers: { 'X-MAL-CLIENT-ID': process.env.MAL_CLIENT_ID } },
            3400,
          ),
        )
      : undefined,
  ])
  const a = d?.Media?.idMal === Number(key) ? d.Media : undefined
  const k = mappedAnime(kitsu, key)
  const m = officialMal?.id === Number(key) ? officialMal : undefined
  const alternateTitle =
    (typeof m?.title === 'string' && m.title.trim()) || k?.attributes?.canonicalTitle
  if (!a && !alternateTitle) throw Error('Animé indisponible')
  const count =
    a?.status === 'FINISHED'
      ? a.episodes
      : a?.status === 'RELEASING' && a.nextAiringEpisode?.episode
        ? a.nextAiringEpisode.episode - 1
        : m?.status === 'finished_airing'
          ? m.num_episodes
          : k?.attributes.status === 'finished'
            ? k.attributes.episodeCount
            : undefined
  const singleFilm =
    a?.format === 'MOVIE' || m?.media_type === 'movie' || k?.attributes.subtype === 'movie'
  const episodes: Episode[] = tv?.length
    ? tv
    : singleFilm
      ? []
      : episodeList(k ? ((await optional(kitsuEpisodes(k.id, count))) ?? []) : [], count)
  let imdbSeriesId: string | undefined
  if (tv?.length && animeShows[key]) {
    const show = await optional(json('https://api.tvmaze.com/shows/' + animeShows[key][0], {}, 2200))
    // MAL identifies a single season. Only import votes for the matched episodes.
    const votes =
      show?.id === animeShows[key][0] ? tvmazeVotes({ id: show.id, url: show.url }, episodes) : undefined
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
    await votes
  }
  const ratings = unique([
    animeDistribution(
      liveRating(d, 'AniList', 'AniList', 'https://anilist.co/anime/' + a?.id, a?.averageScore, 100),
      a?.stats?.scoreDistribution,
    ),
    m &&
    Number.isFinite(m.mean) &&
    m.mean >= 1 &&
    m.mean <= 10 &&
    Number.isSafeInteger(m.num_scoring_users) &&
    m.num_scoring_users > 0
      ? liveRating(
          m,
          'MyAnimeList',
          'MyAnimeList',
          'https://myanimelist.net/anime/' + key,
          m.mean,
          10,
          m.num_scoring_users,
        )
      : undefined,
    animeDistribution(
      liveRating(
        kitsu,
        'Kitsu',
        'Kitsu',
        'https://kitsu.app/anime/' + k?.id,
        k?.attributes?.averageRating,
        100,
      ),
      k?.attributes?.ratingFrequencies,
    ),
  ])
  const props: Card = a
    ? animeCard(a)
    : {
        kind: 'anime',
        id,
        name: alternateTitle,
        year: String(
          (typeof m?.start_date === 'string' ? m.start_date : k?.attributes.startDate)?.slice(0, 4) ??
            '',
        ),
        poster: m?.main_picture?.large ?? k?.attributes.posterImage?.medium,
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
