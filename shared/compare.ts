import {
  scoreText,
  validId,
  communityName,
  communityFirst,
  isPress,
  aggregate,
  type Title,
  type Rating,
} from './model.ts'
import { picks } from './picks.ts'
import { audienceSources } from './audience.ts'
export const firstFilm = 'movie-tt0816692'
export const nextFilm = 'movie-tt15239678'
export const comparisonLimit = 5
const showcase = ['series-tt0903747', 'series-tt0944947', 'series-tt11280740']

// Keep shared left/right URLs and links from title pages working alongside larger selections.
export function comparisonIds(params: URLSearchParams) {
  if (!params.has('ids') && !params.has('left') && !params.has('right')) return [...showcase]
  const incoming = params.get('ids')?.split(',') ?? [
    params.get('left') || firstFilm,
    params.get('right') || '',
  ]
  const ids = [...new Set(incoming.filter((id) => validId.test(id)))].slice(0, comparisonLimit)
  if (ids.length >= 2) return ids
  const a = ids[0] ?? firstFilm
  const b =
    picks.find((t) => t.id !== a && t.id.split('-')[0] === a.split('-')[0])?.id ??
    (a === firstFilm ? nextFilm : firstFilm)
  return [a, b]
}

export const supportsSeasons = (ids: string[]) => ids.some((id) => /^(series|tv|anime)-/.test(id))
export function comparisonState(params: URLSearchParams) {
  const ids = comparisonIds(params)
  const seasons = params.get('view') === 'seasons' && supportsSeasons(ids)
  const source = audienceSources.find((s) => s === params.get('source'))
  return {
    ids,
    seasons,
    common: !seasons && params.get('common') === '1',
    source: seasons ? source : undefined,
  }
}
export type ComparisonState = ReturnType<typeof comparisonState>
export function comparisonPath({ ids, seasons, common, source }: ComparisonState) {
  const pair = ids.length === 2
  const query = pair ? 'left=' + ids[0] + '&right=' + ids[1] : 'ids=' + ids.join(',')
  return (
    '/compare?' +
    query +
    (seasons
      ? '&view=seasons' + (source ? '&source=' + encodeURIComponent(source) : '')
      : common
        ? '&common=1'
        : '')
  )
}
export function duelPath(left: string, right: string) {
  return comparisonPath(comparisonState(new URLSearchParams({ left, right })))
}

export type ComparisonRow = {
  name: string
  key: string
  positive: boolean
  ratings: (Rating | undefined)[]
}
export function comparisonRows(titles: (Title | undefined)[], common = false) {
  const rows = new Map<string, ComparisonRow>()
  function row(name: string, positive = false) {
    const key = name + (positive ? '%' : '/10')
    if (!rows.has(key))
      rows.set(key, { name, key, positive, ratings: Array.from({ length: titles.length }) })
    return rows.get(key)!
  }
  row(communityName)
  titles.forEach((title, i) => {
    for (const rating of title?.ratings ?? []) {
      if (!isPress(rating)) row(rating.source, rating.positive).ratings[i] = rating
    }
  })
  return [...rows.values()]
    .filter((r) => !common || r.ratings.every(Boolean))
    .sort((x, y) => communityFirst(x.name, y.name) || Number(x.positive) - Number(y.positive))
}
export function columnAverage(rows: ComparisonRow[], index: number) {
  return aggregate(rows.flatMap((r) => r.ratings[index] ?? []))
}
export function orderByRating(columns: { id: string; score: number | null }[], ascending: boolean) {
  return columns
    .toSorted((a, b) => {
      if (a.score === null || b.score === null)
        return Number(a.score === null) - Number(b.score === null)
      return ascending ? a.score - b.score : b.score - a.score
    })
    .map((c) => c.id)
}
export function sourceRows(a: Title, b: Title) {
  return comparisonRows([a, b])
    .filter((r) => r.ratings.some(Boolean))
    .map(({ name, key, ratings }) => ({ name, key, left: ratings[0], right: ratings[1] }))
}

// No winner if the displayed scores tie or we only have one comparable value.
export function leadingIndex(row: ComparisonRow) {
  const values = row.ratings.map((r) => (r ? Number(scoreText(r.value)) : null))
  const rated = values.filter((v) => v !== null)
  if (rated.length < 2) return -1
  const best = Math.max(...rated)
  return values.indexOf(best) === values.lastIndexOf(best) ? values.indexOf(best) : -1
}
