import { currentTitle, refreshMs } from '../shared/freshness.ts'
import { detail, selection } from './catalog.ts'
import { community } from './community.ts'
import { optional, cached } from './network.ts'
import { picks } from '../shared/picks.ts'
import { mergeCommunity, episodeVotes, type Title } from '../shared/model.ts'
import { points } from '../shared/analytics.ts'
import type { Editorial } from '../shared/pages.ts'
import { displayRevision } from './imdb/runtime.ts'
import { snapshot } from './snapshots.ts'

export const editorial = snapshot<Editorial>('editorial')
const latest = new Map<string, Title>()
const base = new Map(selection().map((t) => [t.id, t]))
export function summary(item: Title): Title {
  const rated = points(item.episodes).filter((e) => e.v != null)
  const best = rated.reduce<(typeof rated)[number] | undefined>(
    (top, e) => (!top || e.v! > top.v! ? e : top),
    undefined,
  )
  const peak = best
    ? {
        season: best.s,
        episode: best.e,
        name: best.name,
        score: best.v!,
        sources: Object.keys(best.scores).length,
        votes: episodeVotes(best),
        image: best.originalImage ?? best.image,
        thumbnail: best.originalImage && best.originalImage !== best.image ? best.image : undefined,
        count: rated.length,
      }
    : item.peak
  return {
    ...item,
    cast: undefined,
    episodes: [],
    peak,
    ratings: item.ratings.map(({ distribution, ...rating }) => rating),
  }
}
export function remember(item: Title) {
  if (!picks.some((p) => p.id === item.id) || item.cached) return
  const compact = summary(item)
  latest.set(item.id, compact)
}
export function directory(): Title[] {
  return picks.map((p) => {
    const live = latest.get(p.id)
    if (live) return currentTitle(live, Date.now())
    const item = base.get(p.id)
    if (item) return { ...item, episodes: [], cached: true }
    return {
      ...p,
      poster: editorial.items[p.id]?.poster ?? p.poster,
      genres: [],
      episodes: [],
      ratings: [],
      cached: true,
      fetchedAt: editorial.date,
    }
  })
}
export async function standing(id: string) {
  const revision = id.startsWith('game-') ? 0 : displayRevision()
  const result = await cached('standing:' + revision + ':' + id, refreshMs, async () => {
    const [title, votes] = await Promise.all([detail(id), optional(community(id))])
    if (!title) throw Error('Indisponible')
    const compact = summary(mergeCommunity(title, votes ?? []))
    remember(compact)
    return compact
  })
  return currentTitle(result, Date.now())
}
