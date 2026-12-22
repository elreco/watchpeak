import { refreshMs, currentTitle } from '../shared/freshness.ts'
import { detail, selection } from './catalog.ts'
import { community } from './community.ts'
import { optional, cached } from './network.ts'
import { picks } from '../shared/picks.ts'
import { mergeCommunity, type Title } from '../shared/model.ts'
import type { Editorial } from '../shared/pages.ts'
import archive from './editorial.json' with { type: 'json' }

export const editorial: Editorial = archive
const latest = new Map<string, { title: Title; expires: number }>()
const base = new Map(selection().map((t) => [t.id, t]))
export function summary(item: Title): Title {
  const rated = item.episodes.filter((e) => e.tvmazeUrl && e.scores.TVmaze > 0)
  const best = rated.sort((a, b) => b.scores.TVmaze - a.scores.TVmaze)[0]
  const peak = best
    ? {
        season: best.s,
        episode: best.e,
        name: best.name,
        score: best.scores.TVmaze,
        cacheAt: best.cacheAt?.TVmaze,
        image: best.image,
        count: rated.length,
        url: best.tvmazeUrl!,
      }
    : item.peak
  return {
    ...item,
    episodes: [],
    peak,
    ratings: item.ratings.map(({ distribution, ...rating }) => rating),
  }
}
export function remember(item: Title) {
  if (!picks.some((p) => p.id === item.id) || item.cached) return
  const compact = summary(item)
  latest.set(item.id, { title: compact, expires: Date.parse(item.fetchedAt) + refreshMs })
}
export function directory(): Title[] {
  return picks.map((p) => {
    const live = latest.get(p.id)
    if (live && live.expires > Date.now()) return currentTitle(live.title, Date.now())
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
  const result = await cached('standing:' + id, 60000, async () => {
    const [title, votes] = await Promise.all([detail(id), optional(community(id))])
    if (!title) throw Error('Indisponible')
    const compact = summary(mergeCommunity(title, votes ?? []))
    remember(compact)
    return compact
  })
  return currentTitle(result, Date.now())
}
