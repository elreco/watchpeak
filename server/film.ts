import { existsSync } from 'node:fs'
import { enrichEpisodes } from './episodes.ts'
import { legacy } from './legacy.ts'
import { home, type Title, type Episode, type Card } from '../shared/model.ts'
import { escapeQuery as enc, optional, json, liveJson, cacheTime } from './network.ts'
import { attachEpisodes, imdbGraph, imdbUrl, moreScores, liveRating, unique } from './ratings.ts'
const hasCover = ['public', 'dist'].some((root) =>
  existsSync(new URL('../' + root + '/breaking-bad.jpg', import.meta.url)),
)
const cinema = 'https://v3-cinemeta.strem.io/'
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
  const d = await json(cinema + 'catalog/movie/top/search=' + enc(query) + '.json', {}, 3200)
  return (d.metas ?? []).slice(0, 7).map((m: any) => ({
    kind: 'movie',
    name: m.name,
    year: m.releaseInfo || '',
    poster: m.poster,
    id: 'movie-' + m.id,
  }))
}
async function tvShow(key: string) {
  const id = key.startsWith('tt')
    ? key === 'tt0903747'
      ? 169
      : (await json(tv + 'lookup/shows?imdb=' + key)).id
    : key
  return liveJson(tv + 'shows/' + id + '?embed[]=episodes&embed[]=images')
}
export async function film(id: string): Promise<Title> {
  const [category, key] = id.split('-')
  const series = category !== 'movie',
    kind = series ? 'series' : 'movie'
  const show = series ? optional(tvShow(key)) : undefined
  const imdb = category === 'tv' ? (await show)?.externals?.imdb : key
  const metadata = imdb
    ? optional(json(cinema + 'meta/' + kind + '/' + imdb + '.json').then((r) => r.meta))
    : undefined
  const [c, d, graph, extra, old] = await Promise.all([
    metadata,
    show,
    imdb ? optional(imdbGraph(imdb, series)) : undefined,
    imdb ? optional(moreScores(imdb, series)) : undefined,
    imdb
      ? Promise.resolve(metadata).then((c) => optional(legacy(imdb, Number(c?.moviedb_id), series)))
      : undefined,
  ])
  if (!c && !d) throw Error('Titre indisponible')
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
  const videos = (series ? (c?.videos ?? []) : []).filter(standard)
  if (!episodes.length)
    for (const a of videos)
      episodes.push({
        s: a.season,
        e: a.number,
        name: a.name,
        date: a.firstAired?.slice(0, 10),
        image: a.thumbnail,
        scores: {},
      })
  if (series && imdb) await enrichEpisodes(episodes, imdb, Number(c?.moviedb_id))
  attachEpisodes(episodes, graph?.episodes?.episodes?.edges ?? [], 'IMDb', ({ node }) => [
    node.series?.displayableEpisodeNumber?.displayableSeason?.season,
    node.series?.displayableEpisodeNumber?.episodeNumber?.episodeNumber,
    node.ratingsSummary?.aggregateRating,
  ])
  const ratings = unique([
    liveRating(
      graph,
      'IMDb',
      'GraphQL',
      imdbUrl(imdb),
      graph?.ratingsSummary?.aggregateRating,
      10,
      graph?.ratingsSummary?.voteCount,
    ),
    ...(extra ?? []),
    liveRating(d, 'TVmaze', 'TVmaze', d?.url, d?.rating?.average),
  ])
  const last = episodes.at(-1)?.date?.slice(0, 4)
  const year = d?.premiered?.slice(0, 4) ?? ''
  return {
    id,
    name: old?.title ?? d?.name ?? c.name,
    originalName: d?.name ?? c?.name,
    kind,
    year: c?.releaseInfo || year + (last && last !== year ? '–' + last : ''),
    genres: (d?.genres ?? c?.genres ?? []).map((s: string) => genres[s] || s),
    runtime: d?.averageRuntime ? d.averageRuntime + ' min' : c?.runtime,
    poster: d?.image?.original ?? d?.image?.medium ?? c?.poster,
    background:
      id === home && hasCover
        ? '/breaking-bad.jpg'
        : d?._embedded?.images?.find((i: any) => i.type === 'background')?.resolutions.original?.url ||
          c?.background,
    episodes,
    ratings,
    fetchedAt: new Date().toISOString(),
  }
}
