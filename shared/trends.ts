import { allSources } from './analytics.ts'
import { labels } from './model.ts'
import type { DailyItem, Trending } from './pages.ts'

type Ranked = DailyItem & {
  charts: { name: 'TMDB' | 'Trakt'; rank: number }[]
  ranks: number
  watchers?: number
}

export function spotlightTrends(feed: Trending) {
  return rankedTrends(feed).slice(0, 4)
}

// Each provider has its own popularity signal. Combine rank positions only,
// after filtering by media type. Watchers are never added to rating counts.
export function rankedTrends(feed: Trending, category = 'Tout', source = allSources) {
  const merged = new Map<string, Ranked>()
  for (const [provider, list] of [
    ['TMDB', feed.daily ?? []],
    ['Trakt', feed.items],
  ] as const) {
    if (source !== allSources && source !== provider) continue
    let rank = 0
    for (const card of list) {
      if (category !== 'Tout' && labels[card.kind] !== category) continue
      const prior = merged.get(card.id)
      if (prior?.charts.some((c) => c.name === provider)) continue
      rank++
      merged.set(card.id, {
        ...card,
        ...prior,
        poster: prior?.poster ?? card.poster,
        background: prior?.background ?? card.background,
        charts: [...(prior?.charts ?? []), { name: provider, rank }],
        ranks: (prior?.ranks ?? 0) + rank,
        votes: (prior?.votes ?? 0) + (card.votes ?? 0) || undefined,
      })
    }
  }
  return [...merged.values()].sort((a, b) => b.charts.length - a.charts.length || a.ranks - b.ranks)
}
