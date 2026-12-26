import { language, localURL } from '../shared/locale.ts'
import { titlePath } from '../shared/pages.ts'
import { cached, ProviderError } from './network.ts'
import { tmdb } from './screen.ts'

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
) {
  const { type, id, review } = match
  const key = type + '/' + id
  const imdb = await cached('old:' + key, 86400000, async () => {
    try {
      const row = await tmdb(key + '/external_ids')
      if (row?.id !== id) throw new Error('Unverified external ID')
      return typeof row.imdb_id === 'string' && /^tt\d{7,10}$/.test(row.imdb_id)
        ? row.imdb_id
        : undefined
    } catch (e) {
      if (e instanceof ProviderError && e.status === 404) return
      throw e
    }
  })
  if (!imdb) return
  const path = titlePath({ id: (type === 'tv' ? 'series-' : 'movie-') + imdb })
  const season = query.get('season') || ''
  const filter = type === 'tv' && /^[1-9]\d{0,3}$/.test(season) ? '?season=' + season : ''
  return localURL(path + filter + (review ? '#discussion' : ''), language(query.get('lang')))
}
