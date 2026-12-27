import type { Locale } from './locale.ts'
import { localTitle, translator } from './locale.ts'
import { home, labels, scoreText, type Title } from './model.ts'
import { allSources } from './analytics.ts'
import { rankedTrends } from './trends.ts'
import { titlePath, type Trending } from './pages.ts'
import { shareModel, type Settings } from './shareData.ts'
import { credit, trackFor, type Music } from './reelMusic.ts'

export type ReelConfig = Omit<Settings, 'track'> & {
  music?: Music
  name: string
  locale: Locale
  mode: 'title' | 'trending'
  titleId: string
  category: 'all' | 'series' | 'movie'
  chart: 'all' | 'TMDB' | 'Trakt'
  rank: number // zero rotates through the top ten
  source: string
  season: number
  page: number
  flipped: boolean
  caption: string
  feed: boolean
  repeat: boolean
  zone: string
  days: number[] // ISO Monday = 1
  times: string[]
  start: string
  end: string
}
export type Schedule = {
  id: string
  config: ReelConfig
  revision: string
  status: 'active' | 'paused' | 'draft' | 'done' | 'failed'
  next_at: string | null
  last_title: string | null
}
export const metrics = ['views', 'reach', 'likes', 'comments', 'saved', 'shares'] as const
export type Metrics = Partial<Record<(typeof metrics)[number], number>>
export type Publication = {
  id: string
  schedule_id: string
  scheduled_at: string
  name: string
  status: 'preparing' | 'publishing' | 'published' | 'failed' | 'uncertain' | 'skipped'
  title: string | null
  reason: string | null
  permalink: string | null
  username: string
  metrics: Metrics
  measured_at: string | null
}
export type Dashboard = {
  testPost?: boolean
  reviewUntil?: number | null
  enabled: boolean
  paid: boolean
  account: { username: string; insights: boolean; expires_at: string; instagram_id: string } | null
  jobs: Schedule[]
  history: Publication[]
}

export function localDay(date: Date, zone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: zone,
  }).format(date)
}
export function newReel(locale: Locale, zone: string, date = new Date()): ReelConfig {
  return {
    locale,
    zone,
    name: '',
    mode: 'title',
    titleId: home,
    category: 'all',
    chart: 'all',
    rank: 0,
    source: '',
    season: 0,
    page: 1,
    flipped: false,
    author: '',
    hook: '',
    theme: 'violet',
    duration: 7,
    feed: true,
    caption: '{title} · {score}\n\n#WatchPeak',
    repeat: true,
    days: [1, 3, 5],
    times: ['18:00'],
    start: localDay(date, zone),
    end: '',
  }
}

// Compute wall-clock slots in the selected IANA zone. A missing spring hour is
// skipped. In the repeated autumn hour only the earlier instant may be posted.
export function nextRuns(c: ReelConfig, after: number, limit = 1) {
  if (!c.start || !c.times.length || (c.repeat && !c.days.length)) return []
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: c.zone,
    dateStyle: 'short',
    timeStyle: 'short',
    hourCycle: 'h23',
  })
  const wall = (instant: number) => {
    const parts = Object.fromEntries(fmt.formatToParts(instant).map((p) => [p.type, p.value]))
    return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute)
  }
  const day = 86400000
  const first = Date.parse(c.start)
  const today = Math.floor(wall(after) / day) * day
  const begin = Math.max(today, first)
  const stop = !c.repeat ? first : c.end ? Date.parse(c.end) : Infinity
  const result: number[] = []
  for (let d = begin; d <= stop && d <= begin + day * (limit + 2) * 7; d += day) {
    if (c.repeat && !c.days.includes(new Date(d).getUTCDay() || 7)) continue
    const offsets = new Set([d - day, d, d + day].map((t) => wall(t) - t))
    for (const time of [...new Set(c.times)].sort()) {
      const [h, m] = time.split(':').map(Number)
      const target = d + (h * 60 + m) * 60000
      const at = Math.min(...[...offsets].map((o) => target - o).filter((t) => wall(t) === target))
      if (at > after && Number.isFinite(at)) result.push(at)
      if (result.length >= limit) return result
    }
  }
  return result
}

export function pickTrend(c: ReelConfig, feed?: Trending, lastTitle?: string | null) {
  if (!feed) return
  const choices = rankedTrends(
    feed,
    c.category === 'all' ? 'Tout' : labels[c.category],
    c.chart === 'all' ? allSources : c.chart,
  ).slice(0, 10)
  if (!choices.length) return
  const previous = choices.findIndex((t) => t.id === lastTitle)
  const index = c.rank ? c.rank - 1 : (previous + 1) % choices.length
  if (!choices[index] || (!c.rank && choices[index].id === lastTitle)) return
  return { card: choices[index], rank: index + 1 }
}
export function reelParams(c: ReelConfig) {
  const q = new URLSearchParams({
    format: 'portrait',
    layout: 'reel',
    lang: c.locale,
    page: String(c.page),
  })
  if (c.season) q.set('season', String(c.season))
  if (c.source) q.set('source', c.source)
  if (c.flipped) q.set('axes', 'seasons')
  return q
}
export const variables = ['title', 'rank', 'score', 'source', 'best', 'url'] as const
export function reelContent(
  c: ReelConfig,
  title: Title,
  origin: string,
  rank?: number,
  slot = Date.now(),
) {
  const local = localTitle(title, c.locale)
  const params = reelParams(c)
  const model = shareModel(local, params.toString(), c.locale, true, c.page)
  const tr = translator(c.locale)
  const values: Record<string, string> = {
    title: model.title,
    score: model.percent ?? (model.score == null ? '' : scoreText(model.score) + '/10'),
    source: model.source || tr(allSources),
    rank: rank ? '#' + rank : '',
    best: model.best ?? '',
    url: origin + titlePath(title),
  }
  const expand = (v: string) =>
    v.replace(/\{(title|score|source|rank|best|url)\}/g, (_, k: string) => values[k])
  const hook = expand(c.hook) || (rank ? '#' + rank + ' · ' + tr('Tendances du moment') : '')
  const track = trackFor(c.music, localDay(new Date(slot), c.zone), title.genres)
  const caption = [expand(c.caption).trim(), track && credit(track)].filter(Boolean).join('\n\n')
  const valid =
    model.available &&
    ![...(c.caption + '\n' + c.hook).matchAll(/\{(title|score|source|rank|best|url)\}/g)].some(
      (m) => !values[m[1]],
    ) &&
    !title.cached &&
    (model.source || '') === c.source &&
    (!c.season || title.episodes.some((e) => e.s === c.season)) &&
    model.grid.index === c.page &&
    [...caption].length <= 2200 &&
    caption.split(/\s+/).filter((w) => w.startsWith('#')).length <= 30
  const settings: Settings = { hook, author: c.author, duration: c.duration, theme: c.theme, track }
  return { model: { ...model, ...settings }, settings, valid, caption, params, title: local }
}
