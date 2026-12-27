import { language, localURL, languages, supportedLocale, type Locale } from '../shared/locale.ts'
import { titlePath, type CatalogueReference } from '../shared/pages.ts'
import { cached, ProviderError } from './network.ts'
import { tmdb, castMembers, tmdbImage } from './screen.ts'
import { liveRating } from './ratings.ts'
import { validCount } from '../shared/model.ts'
import { detailCacheMs } from '../shared/freshness.ts'

// Numeric "tv-" IDs in the current catalogue belong to TVmaze, not TMDB.
export function legacyMatch(path: string, query: URLSearchParams) {
  const title = /^\/titles\/(tv|movie)\/([1-9]\d{0,8})(?:\/([a-z0-9_%.-]{1,240}))?(\/review)?\/?$/i.exec(
    path,
  )
  if (title)
    return {
      type: title[1].toLowerCase(),
      id: Number(title[2]),
      review: title[3]?.toLowerCase() === 'review' || !!title[4],
    }
  const movie = /^\/(?:title|titre)\/movie-([1-9]\d{0,8})\/?$/.exec(path)
  if (movie) return { type: 'movie', id: Number(movie[1]), review: false }
  const show = /^\/show\/([1-9]\d{0,8})(\/review)?\/?$/.exec(path)
  const type = query.get('type')
  if (show && query.getAll('type').length === 1 && (type === 'tv' || type === 'movie'))
    return { type, id: Number(show[1]), review: !!show[2] }
}

export async function legacyDestination(
  match: NonNullable<ReturnType<typeof legacyMatch>>,
  query: URLSearchParams,
  locale = language(query.get('lang')),
) {
  const { type, id, review } = match
  const key = type + '/' + id
  const imdb = await cached('old:' + key, 86400000, async () => {
    try {
      const row = await tmdb(key + '/external_ids')
      if (row?.id !== id) throw new Error('Unverified external ID')
      return typeof row.imdb_id === 'string' && /^tt\d{7,10}$/.test(row.imdb_id) ? row.imdb_id : null
    } catch (e) {
      if (e instanceof ProviderError && e.status === 404) return
      throw e
    }
  })
  if (imdb === null) return readReference(key, id, type === 'movie', locale)
  if (!imdb) return
  const path = titlePath({ id: (type === 'tv' ? 'series-' : 'movie-') + imdb })
  const season = query.get('season') || ''
  const filter = type === 'tv' && /^[1-9]\d{0,3}$/.test(season) ? '?season=' + season : ''
  return localURL(path + filter + (review ? '#discussion' : ''), supportedLocale(query.get('lang')))
}

// Some real TMDB titles have no IMDb identifier. Keep a useful source page
// without inventing a Watch Peak entity, a community score or an indexable alias.
function readReference(key: string, id: number, movie: boolean, locale: Locale) {
  return cached(
    'ref:' + key + ':' + locale,
    detailCacheMs,
    async (): Promise<CatalogueReference | undefined> => {
      try {
        const row = await tmdb(
          key + '?language=' + languages[locale].tag + '&append_to_response=credits',
          true,
        )
        if (row?.id !== id) throw new Error('Unverified catalogue entry')
        if (row.adult) return
        const name = movie ? row.title || row.original_title : row.name || row.original_name
        if (typeof name !== 'string' || !name.trim()) return
        const sourceURL = 'https://www.themoviedb.org/' + key
        return {
          name: name.trim(),
          kind: movie ? 'movie' : 'series',
          sourceURL,
          year: String(movie ? row.release_date : row.first_air_date).match(/^\d{4}/)?.[0] ?? '',
          poster: tmdbImage(row.poster_path, 'w342'),
          cast: castMembers(row.credits?.cast),
          synopsis: typeof row.overview === 'string' ? row.overview.trim().slice(0, 1000) : undefined,
          rating: validCount(row.vote_count)
            ? liveRating(row, 'TMDB', 'TMDB', sourceURL, row.vote_average, 10, row.vote_count)
            : undefined,
        }
      } catch (e) {
        if (e instanceof ProviderError && e.status === 404) return
        throw e
      }
    },
  )
}
