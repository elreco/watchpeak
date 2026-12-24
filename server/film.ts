import { localMovie } from './movie-index.ts'
import { existsSync } from 'node:fs'
import { enrichEpisodes } from './episodes.ts'
import { frenchId } from './allocine.ts'
import { picks } from '../shared/picks.ts'
import { movieSearch, tmdbImage, tmdbTitle, traktTitle } from './screen.ts'
import { home, type Title, type Episode, type Card } from '../shared/model.ts'
import { escapeQuery as enc, optional, json, liveJson, cacheTime } from './network.ts'
import { imdbUrl } from '../shared/providerLinks.ts'
import { attachImdb, imdbGraph } from './partners.ts'
import { moreScores, liveRating, unique } from './ratings.ts'
const hasCover = ['public', 'dist'].some((root) =>
  existsSync(new URL('../' + root + '/breaking-bad.jpg', import.meta.url)),
)
const tv = 'https://api.tvmaze.com/'
const genres: Record<string, string> = {
  Drama: 'Drame',
  Crime: 'Crime',
  Adventure: 'Aventure',
  Comedy: 'Comédie',
  History: 'Histoire',
  Horror: 'Horreur',
  Mystery: 'Mystère',
  Fantasy: 'Fantastique',
  'Science-Fiction': 'Science-fiction',
  'Sci-Fi': 'Science-fiction',
  War: 'Guerre',
  Family: 'Famille',
  Biography: 'Biographie',
}
const tvId = (d: any) => (d.externals?.imdb ? 'series-' + d.externals.imdb : 'tv-' + d.id)
export async function filmSearch(query: string, series: boolean): Promise<Card[]> {
  if (series) {
    const d = await json(tv + 'search/shows?q=' + enc(query), {}, 3200)
    return d.slice(0, 7).map(({ show: s }: any) => ({
      kind: 'series',
      id: tvId(s),
      name: s.name,
      poster: s.image?.medium,
      year: s.premiered?.slice(0, 4) || '',
    }))
  }
  return movieSearch(query)
}
async function tvShow(key: string) {
  const id = key.startsWith('tt')
    ? key === 'tt0903747'
      ? 169
      : (await json(tv + 'lookup/shows?imdb=' + key)).id
    : key
  const show = await liveJson(tv + 'shows/' + id + '?embed[]=episodes&embed[]=images')
  if (show?.id !== Number(id) || (key.startsWith('tt') && show.externals?.imdb !== key))
    throw Error('Série différente')
  return show
}
export async function film(id: string): Promise<Title> {
  const [category, key] = id.split('-')
  const series = category !== 'movie',
    kind = series ? 'series' : 'movie'
  const show = series ? optional(tvShow(key)) : undefined
  const external = category === 'tv' ? (await show)?.externals?.imdb : key
  const imdb = typeof external === 'string' && /^tt\d{7,10}$/.test(external) ? external : undefined
  const [tmdb, d, graph, extra, trakt] = await Promise.all([
    imdb ? optional(tmdbTitle(imdb, series)) : undefined,
    show,
    imdb ? optional(imdbGraph(imdb, series)) : undefined,
    imdb ? optional(moreScores(imdb, series)) : undefined,
    imdb ? optional(traktTitle(imdb, series)) : undefined,
  ])
  const m = tmdb?.metadata
  const pick = picks.find((x) => x.id === id)
  const local = !series && !m?.title && !trakt?.name && !pick ? localMovie(key) : undefined
  const name = m?.title || m?.name || d?.name || trakt?.name || (!series && pick?.name) || local?.name
  if (typeof name !== 'string' || !name) throw Error('Titre indisponible')
  const cacheAt = cacheTime(d)
  const standard = (a: any) => Number.isInteger(a.season) && a.season > 0 && a.number > 0
  const episodes: Episode[] = series
    ? (d?._embedded?.episodes ?? []).filter(standard).map((a: any) => ({
        s: a.season,
        e: a.number,
        name: a.name,
        tvmazeUrl: a.url,
        date: a.airdate,
        image: a.image?.medium,
        minutes: a.runtime,
        scores: a.rating?.average ? { TVmaze: a.rating.average } : {},
        cacheAt: cacheAt !== undefined && a.rating?.average ? { TVmaze: cacheAt } : undefined,
      }))
    : []
  if (series && imdb)
    await enrichEpisodes(
      episodes,
      imdb,
      Number(tmdb?.key),
      m?.seasons?.map((row: any) => row.season_number),
    )
  if (graph) attachImdb(episodes, graph.episodes)
  const ratings = unique([
    liveRating(
      graph?.ratingsSummary,
      'IMDb',
      'GraphQL',
      imdb ? imdbUrl(imdb) : '',
      graph?.ratingsSummary?.aggregateRating,
      10,
      graph?.ratingsSummary?.voteCount,
    ),
    ...(extra ?? []),
    liveRating(d, 'TVmaze', 'TVmaze', d?.url, d?.rating?.average),
  ])
  const last = episodes.at(-1)?.date?.slice(0, 4)
  const year =
    (d?.premiered || m?.first_air_date || m?.release_date)?.slice(0, 4) ||
    trakt?.year ||
    pick?.year ||
    local?.year ||
    ''
  const minutes = d?.averageRuntime || m?.runtime || m?.episode_run_time?.[0]
  return {
    id,
    name,
    allocineId: frenchId(id),
    imdbSeriesId: category === 'tv' ? imdb : undefined,
    traktSlug: series ? trakt?.slug : undefined,
    originalName: d?.name || trakt?.name || m?.original_name || m?.original_title,
    kind,
    year: year + (year && last && last !== year ? '–' + last : ''),
    genres: (d?.genres ?? m?.genres?.map((g: any) => g.name) ?? []).map((s: string) => genres[s] || s),
    runtime: minutes ? minutes + ' min' : undefined,
    poster: d?.image?.original ?? d?.image?.medium ?? tmdbImage(m?.poster_path) ?? pick?.poster,
    background:
      id === home && hasCover
        ? '/breaking-bad.jpg'
        : d?._embedded?.images?.find((i: any) => i.type === 'background')?.resolutions.original?.url ||
          tmdbImage(m?.backdrop_path, 'w1280'),
    episodes,
    ratings,
    fetchedAt: new Date().toISOString(),
  }
}
