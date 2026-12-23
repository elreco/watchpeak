import { mean, scoreText, type Episode } from './model.ts'

export const bands = [
  [9.5, 8, '9.5 – 10', '#d3f69a'],
  [9, 7, '9 – 9.4', '#6cebbd'],
  [8.5, 6, '8.5 – 8.9', '#42d3d7'],
  [8, 5, '8 – 8.4', '#65a7ef'],
  [7.5, 4, '7.5 – 7.9', '#405fba'],
  [7, 3, '7 – 7.4', '#6257a7'],
  [6, 2, '6 – 6.9', '#96549d'],
  [0, 1, '< 6', '#db718e'],
] as const
export const band = (value?: number | null) => {
  const displayed = Number(scoreText(value))
  return bands.find(([min]) => displayed >= min)
}
export type Point = Episode & { v: number | null }
export const code = (a: Pick<Episode, 's' | 'e'>) => 'S' + a.s + ' E' + a.e

export const allSources = 'Toutes les sources'

// Count an episode once in the combined view, even when several providers rated it.
export function episodeCoverage(episodes: Episode[]) {
  const counts = new Map<string, number>()
  for (const ep of episodes) {
    const names = Object.keys(ep.scores)
    if (names.length) names.push(allSources)
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return counts
}

export function points(episodes: Episode[], source?: string, season?: number): Point[] {
  return episodes
    .filter((p) => season == null || p.s === season)
    .map((p) => ({ ...p, v: source ? (p.scores[source] ?? null) : mean(Object.values(p.scores)) }))
    .sort((a, b) => a.s - b.s || a.e - b.e)
}
export function measures(scores: number[]) {
  const sorted = [...scores].sort((a, b) => a - b)
  const n = sorted.length
  const avg = mean(sorted)
  const mid = Math.floor(n / 2)
  const median = n ? (n % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null
  const deviation =
    avg === null ? null : Math.sqrt(sorted.reduce((acc, v) => acc + (v - avg) ** 2, 0) / n)
  return { avg, median, deviation, span: n >= 2 ? sorted.at(-1)! - sorted[0] : null }
}
type Rated = Episode & { v: number }
export function analyze(data: Point[]) {
  const rated = data.filter((p): p is Rated => p.v !== null)
  const stats = measures(rated.map((p) => p.v))
  const counts = bands.map(() => 0)
  let run: Rated[] = []
  let best: Rated[] = []
  let rise: { from: Rated; to: Rated; delta: number } | undefined
  let trio: Rated[] = []
  let trioAvg = -1
  let last: Rated | undefined
  const window: Rated[] = []
  let good = 0
  for (const p of rated) {
    counts[bands.indexOf(band(p.v)!)]++
    if (last && p.s === last.s && p.e === last.e + 1) {
      const delta = p.v - last.v
      if (delta > 0 && (!rise || delta > rise.delta)) rise = { from: last, to: p, delta }
    } else {
      run = []
      window.length = 0
    }
    window.push(p)
    if (window.length > 3) window.shift()
    if (window.length === 3) {
      const avg = mean(window.map((e) => e.v))!
      if (avg > trioAvg) {
        trio = [...window]
        trioAvg = avg
      }
    }
    if (Number(scoreText(p.v)) >= 8) {
      good++
      run.push(p)
      if (run.length > best.length) best = run
    } else run = []
    last = p
  }
  const seasons = Object.entries(Object.groupBy(data, (p) => p.s)).map(([s, group]) => {
    const row = group!
    const values = row.flatMap((p) => (p.v === null ? [] : [p.v]))
    const first = row[0]
    const end = row.at(-1)!
    return {
      s,
      row,
      count: values.length,
      ...measures(values),
      delta: first.e === 1 && end.e > 1 && end.v != null && first.v != null ? end.v - first.v : null,
    }
  })
  return {
    ...stats,
    good,
    best,
    trio,
    trioAvg: trio.length ? trioAvg : null,
    rise,
    seasons,
    counts,
    rated,
  }
}
