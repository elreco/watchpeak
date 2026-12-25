import type { Card } from '../shared/model.ts'
import { observations } from './observations.ts'
import { selection, detail } from './catalog.ts'
import { cached, optional, json } from './network.ts'
import { hasTmdb, tmdb, tmdbImage } from './screen.ts'

// Profile cards need a poster and a name, not a full refresh of all rating providers.
async function lookup(id: string): Promise<Card> {
  const known = observations().read(id) ?? selection().find((x) => x.id === id)
  const [type, key] = id.split('-')
  if (known) return known
  if (hasTmdb && (type === 'series' || type === 'movie')) {
    const res = await optional(tmdb('find/' + key + '?external_source=imdb_id&language=fr-FR'))
    const hits = type === 'movie' ? res?.movie_results : res?.tv_results
    if (hits?.length === 1) {
      const o = hits[0]
      if (o.name || o.title)
        return {
          id,
          name: o.name ?? o.title,
          originalName: o.original_name ?? o.original_title,
          kind: type,
          year: (o.first_air_date ?? o.release_date ?? '').slice(0, 4),
          poster: tmdbImage(o.poster_path, 'w342'),
        }
    }
  }
  if (type === 'tv' || type === 'series') {
    const o = await json(
      'https://api.tvmaze.com/' + (type === 'tv' ? 'shows/' + key : 'lookup/shows?imdb=' + key),
      {},
      4500,
    )
    if (o?.name && (type === 'tv' ? String(o.id) === key : o.externals?.imdb === key))
      return {
        id,
        name: o.name,
        kind: 'series',
        year: (o.premiered || '').slice(0, 4),
        poster: o.image?.medium,
      }
  } else {
    const t = await detail(id)
    if (t) return t
  }
  throw Error('Missing media')
}
export async function mediaLabels(ids: string[]) {
  const result: Card[] = []
  for (let i = 0; i < ids.length; i += 4) {
    await Promise.all(
      ids.slice(i, i + 4).map(async (id) => {
        const c = await optional(
          cached('label:' + id, 86400000, async () => {
            const { name, originalName, poster, kind, year } = await lookup(id)
            return { id, name, originalName, poster, kind, year }
          }),
        )
        if (c) result.push(c)
      }),
    )
  }
  return result
}
