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

// Each slot owns a pair of existing title/community hooks. Reordering the visible
// columns or deleting a neighbour must not restart requests for unchanged ids.
export function comparisonSlots(ids: readonly string[], previous: readonly string[] = []) {
  const slots = previous.map((id) => (ids.includes(id) ? id : ''))
  for (const id of ids) {
    if (slots.includes(id)) continue
    const next = slots.indexOf('')
    if (next < 0) slots.push(id)
    else slots[next] = id
  }
  while (slots.length && !slots.at(-1)) slots.pop()
  return slots
}
