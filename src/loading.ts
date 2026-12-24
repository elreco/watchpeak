import { currentTitle, fresh } from '../shared/freshness.ts'
import type { Card, Title } from '../shared/model.ts'

function normalize(value: string) {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

// During debounce, keep only suggestions that still match the input.
export function suggestionsFor(query: string, previous: Card[], local: Card[]) {
  const needle = normalize(query)
  if (!needle) return []
  const seen = new Set<string>()
  return [...previous, ...local].filter((card) => {
    if (seen.has(card.id) || !normalize(card.name).includes(needle)) return false
    seen.add(card.id)
    return true
  })
}

// The refresh interval is not a score's expiry. A fallback or an older response
// should not evict a valid observation. Individual sources still expire normally.
export function displayTitle(seed: Title, update: Title | undefined, now: number) {
  if (!update || update.id !== seed.id) return currentTitle(seed, now)
  if (
    !seed.cached &&
    fresh(seed.fetchedAt, now) &&
    (update.cached ||
      !fresh(update.fetchedAt, now) ||
      Date.parse(seed.fetchedAt) > Date.parse(update.fetchedAt))
  )
    return currentTitle(seed, now)
  return currentTitle(update, now)
}

type Pair = readonly [string, string]
export function comparisonSlots([a, b]: Pair, previous?: Pair) {
  const reversed = previous?.[0] === b || previous?.[1] === a
  return { slots: (reversed ? [b, a] : [a, b]) as Pair, reversed }
}
