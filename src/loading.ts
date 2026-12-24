import { currentTitle, mergeObservations, validObservation } from '../shared/freshness.ts'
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

// Late responses cannot evict a newer result for the same title.
export function displayTitle(seed: Title, update: Title | undefined, now: number) {
  const previous = currentTitle(seed, now)
  if (!update || update.id !== seed.id || !validObservation(update.fetchedAt, now)) return previous
  const next = currentTitle(update, now)
  return mergeObservations(previous, next)
}

type Pair = readonly [string, string]
export function comparisonSlots([a, b]: Pair, previous?: Pair) {
  const reversed = previous?.[0] === b || previous?.[1] === a
  return { slots: (reversed ? [b, a] : [a, b]) as Pair, reversed }
}
