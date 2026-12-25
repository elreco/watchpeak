import { validId, communityFirst, type Title } from './model.ts'
import { picks } from './picks.ts'
export const firstFilm = 'movie-tt0816692'
export const nextFilm = 'movie-tt15239678'
export function comparisonIds(params: URLSearchParams) {
  const left = params.get('left') || firstFilm
  const a = validId.test(left) ? left : firstFilm
  const right = params.get('right') || ''
  const b =
    validId.test(right) && a !== right
      ? right
      : (picks.find((t) => t.id !== a && t.id.split('-')[0] === a.split('-')[0])?.id ??
        (a === firstFilm ? nextFilm : firstFilm))
  return [a, b] as const
}
export function duelPath(left: string, right: string) {
  const [a, b] = comparisonIds(new URLSearchParams({ left, right }))
  return '/comparer?left=' + a + '&right=' + b
}
export function sourceRows(a: Title, b: Title) {
  const key = (r: Title['ratings'][number]) => r.source + (r.positive ? '%' : '/10')
  return Array.from(new Map([...a.ratings, ...b.ratings].map((r) => [key(r), r])).values())
    .sort((x, y) => communityFirst(x.source, y.source) || Number(!!x.positive) - Number(!!y.positive))
    .map((r) => ({
      name: r.source,
      key: key(r),
      left: a.ratings.find((x) => key(x) === key(r)),
      right: b.ratings.find((x) => key(x) === key(r)),
    }))
}
