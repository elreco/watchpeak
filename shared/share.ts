import { retiredSource, type Title } from './model.ts'

// Separate live exports from older URLs that browsers may have cached for hours.
export const cardPath = (id: string) => '/ui/card/live/' + id + '.png'

export function scope(query: URLSearchParams, title?: Title) {
  const season = Number(query.get('season'))
  const source = query.get('source') || ''
  const x = query.get('axes')
  const view = query.get('view')
  const axes = (x === 'seasons' || x === 'episodes') && (!title || title.episodes.length) ? x : undefined
  const params = new URLSearchParams()
  const validSeason =
    Number.isInteger(season) &&
    season > 0 &&
    season <= 9999 &&
    (!title || title.episodes.some((p) => p.s === season))
  const validSource =
    !retiredSource(source) &&
    /^[\p{L}0-9 .-]{1,32}$/u.test(source) &&
    (!title ||
      source === 'Watch Peak' ||
      title.episodes.some((p) => (!validSeason || p.s === season) && Object.hasOwn(p.scores, source)) ||
      (!validSeason &&
        title.ratings.some((r) => r.source === source) &&
        !title.episodes.some((p) => Object.keys(p.scores).length)))
  if (validSeason) params.set('season', String(season))
  if (validSource) params.set('source', source)
  if (axes) params.set('axes', axes)
  if ((view === 'list' || view === 'curve') && (!title || title.episodes.length))
    params.set('view', view)
  return {
    axes,
    season: validSeason ? season : undefined,
    source: validSource ? source : undefined,
    query: params.size ? '?' + params : '',
  }
}
