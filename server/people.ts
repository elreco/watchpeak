import type { FilmographyData } from '../shared/model.ts'
import { languages, type Locale } from '../shared/locale.ts'
import { cached, ProviderError } from './network.ts'
import { hasTmdb, tmdb, tmdbImage } from './screen.ts'

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}
const jobs = new Map([
  ['Director', 'Réalisation'],
  ['Screenplay', 'Scénario'],
  ['Writer', 'Scénario'],
  ['Creator', 'Création'],
  ['Original Music Composer', 'Musique'],
  ['Producer', 'Production'],
])

export function filmography(id: number, row: any): FilmographyData | undefined {
  if (row?.id !== id || !text(row.name)) throw new Error('Unverified person')
  if (row.adult) return
  const { cast, crew } = row.combined_credits ?? {}
  if (!Array.isArray(cast) || !Array.isArray(crew)) throw new Error('Incomplete credits')
  const credits = new Map<string, FilmographyData['credits'][number]>()
  const rows = [...cast, ...crew.filter((c) => jobs.has(c?.job))].filter(
    (c) =>
      c &&
      !c.adult &&
      ['movie', 'tv'].includes(c.media_type) &&
      Number.isSafeInteger(c.id) &&
      c.id > 0 &&
      c.id <= 999999999,
  )
  // A single talk-show appearance should not outweigh a lead role in a series.
  function prominence(c: any) {
    const cameo =
      /^(self|himself|herself|lui-même|elle-même)\b/i.test(text(c.character)) ||
      (Array.isArray(c.genre_ids) && c.genre_ids.includes(10767))
    const recurring = Math.min(Number(c.episode_count) || 0, 40)
    return (
      (cameo ? -100 : 0) +
      Math.log1p(c.vote_count || 0) * 2 +
      Math.log1p(c.popularity || 0) +
      Math.log1p(recurring)
    )
  }
  rows.sort((a, b) => prominence(b) - prominence(a))
  for (const c of rows) {
    const movie = c.media_type === 'movie'
    const name = movie ? text(c.title) : text(c.name)
    const year = text(movie ? c.release_date : c.first_air_date).match(/^\d{4}/)?.[0]
    const path = '/titles/' + c.media_type + '/' + c.id
    if (!year || !name || credits.has(path)) continue
    credits.set(path, {
      name,
      year,
      kind: movie ? 'movie' : 'series',
      path,
      poster: tmdbImage(c.poster_path, 'w342'),
      role: text(c.character) || jobs.get(c.job),
    })
    if (credits.size === 12) break
  }
  return {
    id,
    name: text(row.name),
    photo: tmdbImage(row.profile_path, 'w342'),
    credits: [...credits.values()],
  }
}

export function readPerson(id: number, locale: Locale = 'fr') {
  return cached('person:' + id + ':' + locale, 6 * 3600000, async () => {
    if (!hasTmdb) throw new Error('TMDB unavailable')
    try {
      const data = await tmdb(
        'person/' + id + '?language=' + languages[locale].tag + '&append_to_response=combined_credits',
      )
      return filmography(id, data)
    } catch (e) {
      if (e instanceof ProviderError && e.status === 404) return
      throw e
    }
  })
}
