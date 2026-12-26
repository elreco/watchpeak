import type { Episode, Title } from './model.ts'

// Identifier links only. Wikidata P345 ↔ P1265 (film) or P1267 (series), never its ratings.
export const allocineIds: Readonly<Record<string, number>> = {
  'series-tt0903747': 3517,
  'series-tt0944947': 7157,
  'series-tt11280740': 26062,
  'series-tt3032476': 16950,
  'series-tt4574334': 19156,
  'series-tt2085059': 10855,
  'series-tt2356777': 11058,
  'series-tt7366338': 22429,
  'series-tt5753856': 20328,
  'series-tt5180504': 22146,
  'series-tt3581920': 26316,
  'series-tt11126994': 29127,
  'movie-tt0816692': 114782,
  'movie-tt15239678': 278742,
  'movie-tt1375666': 143692,
  'movie-tt6751668': 255238,
  'movie-tt0468569': 115362,
  'movie-tt15398776': 296168,
  'movie-tt0137523': 21189,
  'movie-tt0111161': 11736,
}

export const imdbUrl = (id: string) => 'https://www.imdb.com/title/' + id + '/'
export function imdbEpisodeLink(title: string, episode: Pick<Episode, 's' | 'imdbId'>) {
  const series = /^series-(tt\d{7,10})$/.exec(title)?.[1]
  const { imdbId, s } = episode
  if (imdbId && imdbId !== series && /^tt\d{7,10}$/.test(imdbId))
    return { href: imdbUrl(imdbId) + 'ratings/', exact: true }
  if (series && Number.isSafeInteger(s) && s > 0)
    return { href: imdbUrl(series) + 'episodes/?season=' + s, exact: false }
}
export function allocineUrl(id: number, series: boolean) {
  const page = series ? 'series/ficheserie_gen_cserie=' : 'film/fichefilm_gen_cfilm='
  return 'https://www.allocine.fr/' + page + id + '.html'
}

// Steam supplies the game identifier. Always open the players' PC page, even
// when another platform is the default on the general game page.
export function metacriticUrl(slug?: string) {
  if (typeof slug === 'string' && /^[a-z0-9][a-z0-9-]{0,179}$/.test(slug))
    return 'https://www.metacritic.com/game/' + slug + '/user-reviews/?platform=pc'
}

// Only link a scored provider to the episode itself. A season or search page
// would suggest the source had identified the exact episode.
export function episodeSourceUrl(
  title: Pick<Title, 'id' | 'ratings' | 'traktSlug' | 'imdbSeriesId'>,
  ep: Episode,
  source: string,
) {
  if (!Object.hasOwn(ep.scores, source)) return
  if (
    source === 'TVmaze' &&
    /^https:\/\/www\.tvmaze\.com\/episodes\/\d+(?:\/[\w-]+)?$/.test(ep.tvmazeUrl ?? '')
  )
    return ep.tvmazeUrl
  if (source === 'IMDb') {
    const link = imdbEpisodeLink(title.imdbSeriesId ? 'series-' + title.imdbSeriesId : title.id, ep)
    if (link?.exact) return link.href
  }
  if (![ep.s, ep.e].every((n) => Number.isSafeInteger(n) && n > 0)) return
  if (source === 'Trakt' && title.traktSlug && /^[a-z0-9-]+$/.test(title.traktSlug))
    return 'https://trakt.tv/shows/' + title.traktSlug + '/seasons/' + ep.s + '/episodes/' + ep.e
  if (source === 'TMDB') {
    const url = title.ratings.find((r) => r.source === source)?.url
    if (url && /^https:\/\/www\.themoviedb\.org\/tv\/\d+$/.test(url))
      return url + '/season/' + ep.s + '/episode/' + ep.e
  }
}

// A link is never a rating. Keep it out of the average, filters and public API.
export function ratingLinks(
  title: Pick<Title, 'id' | 'name' | 'ratings' | 'allocineId' | 'metacriticSlug'>,
  french: boolean,
) {
  if (/^game-[1-9]\d{0,8}$/.test(title.id)) {
    const href = metacriticUrl(title.metacriticSlug)
    return href && !title.ratings.some((r) => r.source === 'Metacritic')
      ? [{ source: 'Metacritic', href, search: false }]
      : []
  }
  const match = /^(series|movie)-(tt\d{7,10})$/.exec(title.id)
  if (!match) return []
  const links = []
  if (!title.ratings.some((r) => r.source === 'IMDb'))
    links.push({ source: 'IMDb', href: imdbUrl(match[2]) + 'ratings/', search: false })
  if (french && !title.ratings.some((r) => r.source === 'AlloCiné')) {
    const id = allocineIds[title.id] ?? title.allocineId
    links.push({
      source: 'AlloCiné',
      href: id
        ? allocineUrl(id, match[1] === 'series')
        : 'https://www.allocine.fr/rechercher/?q=' +
          encodeURIComponent(title.name.slice(0, 200).toWellFormed()),
      search: !id,
    })
  }
  return links
}
