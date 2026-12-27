import { voteText } from './votes.ts'
import {
  isPress,
  aggregate,
  communityFirst,
  episodeVotes,
  scoreText,
  sourceLabel,
  singular,
  type Title,
} from './model.ts'
import { allSources, episodeCoverage, code, points, analyze } from './analytics.ts'
import { translator, type Locale } from './locale.ts'
import { scope } from './share.ts'

export const palettes = {
  violet: ['#bba9ff', '#a18bff', '#121126', '#6cebbd'],
  lagoon: ['#72f1cf', '#30cebb', '#08272a', '#a8c9ff'],
  rose: ['#ffacc8', '#ee87bb', '#28132a', '#decaff'],
} as const
export type Palette = keyof typeof palettes
type Cell = { s: number; e: number; v: number | null }
export type Panel = { columns: string[]; lines: { label: string; cells: (Cell | null)[] }[] }
export type GridPage = { panels: Panel[]; across: number; index: number; total: number }
export function pageNumber(value: string | null) {
  const p = Number(value)
  return Number.isSafeInteger(p) && p > 0 && p <= 9999 ? p : 1
}
function chunks<T>(values: T[], limit: number) {
  const n = Math.ceil(values.length / limit)
  if (!n) return []
  const width = Math.ceil(values.length / n)
  return Array.from({ length: Math.ceil(values.length / width) }, (_, i) =>
    values.slice(i * width, (i + 1) * width),
  )
}
// Split the longer axis into labelled blocks. Keep a consistent grid even when
// seasons have gaps. Only build cells for the requested page.
export function gridPage(
  rows: Cell[][],
  vertical: boolean,
  flipped: boolean,
  page: number,
  reel = false,
): GridPage {
  const all = rows.flat()
  const seasons = rows.map((row) => row[0].s)
  const episodes = Array.from(new Set(all.map((x) => x.e))).sort((a, b) => a - b)
  const across = flipped ? seasons : episodes
  const down = flipped ? episodes : seasons
  const cols = reel ? 10 : vertical ? 13 : 20
  const lines = reel ? 11 : vertical ? 14 : 11
  const blockCols = down.length === 1 ? (vertical ? (across.length <= 16 ? 4 : 8) : 12) : cols
  const stacked = chunks(across, blockCols)
  // A tall transposed grid can fit in two or more columns.
  const side = across.length <= cols / 2 && down.length >= 8
  const perRow = side
    ? Math.min(Math.floor(cols / (across.length + 0.9)), Math.ceil(down.length / (vertical ? 9 : 7)), 4)
    : 1
  const blocks = chunks(down, lines)
  const perPage = side
    ? Math.max(1, perRow)
    : Math.min(4, Math.max(1, Math.floor((lines + 1) / ((blocks[0]?.length ?? 0) + 1))))
  const cells = new Map(all.map((c) => [c.s + 'x' + c.e, c]))
  const get = (x: number, y: number) => cells.get(flipped ? x + 'x' + y : y + 'x' + x)
  const parts = blocks
    .flatMap((ys) => stacked.map((xs) => ({ ys, xs })))
    .filter(({ ys, xs }) => !reel || ys.some((y) => xs.some((x) => get(x, y))))
  const total = Math.max(1, Math.ceil(parts.length / perPage))
  const index = Math.max(1, Math.min(total, page))
  const slice = parts.slice((index - 1) * perPage, index * perPage)
  let columns = side ? Math.max(1, slice.length) : 1
  // Keep the same episodes on each page. In the wide format the grid area is
  // about 4:1, so taller tables read better as adjacent blocks of square cells.
  if (slice.length && (side || slice.length === 1)) {
    const xs = slice[0].xs
    const ys = slice.flatMap((part) => part.ys)
    const target = vertical
      ? perRow
      : Math.min(4, Math.floor(ys.length / 4), Math.round(Math.sqrt((4 * ys.length) / (xs.length + 1))))
    if (ys.length >= 8 && target > slice.length) {
      const parts = chunks(ys, Math.ceil(ys.length / target))
      slice.splice(0, slice.length, ...parts.map((batch) => ({ ys: batch, xs })))
      columns = parts.length
    }
  }
  const panels = slice.map(({ ys, xs }) => ({
    columns: xs.map((x) => (flipped ? 'S' : 'E') + x),
    lines: ys.map((y) => ({
      label: (flipped ? 'E' : 'S') + y,
      cells: xs.map((x) => get(x, y) ?? null),
    })),
  }))
  return { index, total, across: columns, panels }
}
// A local export choice overrides the chart without changing the open title page.
export function shareSelection(title: Title, search: string, choice?: string) {
  const params = new URLSearchParams(search)
  if (choice === allSources) params.delete('source')
  else if (choice) params.set('source', choice)
  const filter = scope(params, title)
  const episodes = filter.season ? title.episodes.filter((e) => e.s === filter.season) : title.episodes
  const coverage = episodeCoverage(episodes)
  const hints = new Map<string, string>()
  hints.set('Watch Peak', episodes.length ? '0 / ' + episodes.length : '—')
  if (coverage.size || filter.season) {
    for (const [name, count] of coverage) hints.set(name, count + ' / ' + episodes.length)
  } else {
    for (const rating of title.ratings)
      if (!isPress(rating))
        hints.set(rating.source, rating.positive ? rating.raw : scoreText(rating.value) + '/10')
  }
  const options = [
    allSources,
    ...[...hints.keys()]
      .filter((name) => name !== allSources)
      .sort((a, b) => communityFirst(a, b) || a.localeCompare(b)),
  ]
  const selected = filter.source ?? allSources
  const fallback = !!params.get('source') && !filter.source
  return { ...filter, options, hints, selected, fallback }
}

export function shareModel(title: Title, search: string, locale: Locale, vertical = true, page = 1) {
  const tr = translator(locale)
  const { season, source, axes } = scope(new URLSearchParams(search), title)
  const data = points(title.episodes, source, season)
  const { avg, median, rated, seasons } = analyze(data)
  const top = rated.length ? rated.reduce((a, b) => (a.v >= b.v ? a : b)) : null
  const rows = seasons.map((s) => s.row.map(({ s, e, v }) => ({ s, e, v })))
  const selected = title.ratings.filter((r) => !isPress(r) && (!source || r.source === source))
  const global = source ? (selected.find((r) => !r.positive)?.value ?? null) : aggregate(selected)
  const stats = !!top || !!season || (!!rows.length && !title.ratings.length)
  const score = stats ? avg : global
  const positive = !stats && global == null ? selected.find((x) => x.positive) : undefined
  const episodeTotal = rated.reduce((n, ep) => n + (episodeVotes(ep, source) ?? 0), 0)
  const sources = [...selected]
    .sort((a, b) => communityFirst(a.source, b.source))
    .map((r) => ({
      name: r.source,
      label: tr(sourceLabel(r.source)),
      v: r.value,
      score: r.positive ? r.raw : scoreText(r.value),
      votes: voteText(r.count, locale, true, r),
      positive: !!r.positive,
    }))
  const reel = vertical && new URLSearchParams(search).get('layout') === 'reel'
  const grid = gridPage(stats ? rows : [], vertical, axes === 'seasons', page, reel)
  const coverage = rated.length + '/' + data.length + ' ' + tr('notés')
  const suffix = grid.total > 1 ? tr('Extrait') + ' ' + grid.index + '/' + grid.total : ''
  return {
    title: title.name,
    reel,
    locale,
    score,
    median,
    percent: positive?.raw,
    global,
    label: tr(
      positive
        ? 'Avis positifs'
        : stats
          ? 'Moyenne des épisodes'
          : source
            ? 'Note du titre'
            : 'Score global',
    ),
    caption: [
      tr(singular[title.kind]),
      title.year,
      season
        ? tr('Saison') + ' ' + season
        : rows.length
          ? rows.length + ' ' + tr(rows.length === 1 ? 'saison' : 'saisons')
          : title.runtime,
    ]
      .filter(Boolean)
      .join('   ·   '),
    stats,
    rows,
    grid,
    source,
    best: top ? code(top) : null,
    peak: top?.v ?? null,
    episodeVotes: voteText(episodeTotal, locale, true),
    count: stats
      ? [coverage, !source && voteText(episodeTotal, locale, true), suffix].filter(Boolean).join('  ·  ')
      : sources.length + ' ' + tr(sources.length === 1 ? 'source' : 'sources'),
    sources,
    none: tr('Sans note'),
    available: !title.imdbDaily?.personal && !!(top || (!stats && sources.length)),
  }
}
export type ShareModel = ReturnType<typeof shareModel>
export type Settings = {
  theme: Palette
  hook: string
  author: string
  duration: number
  track?: import('./reelMusic.ts').Track
}
