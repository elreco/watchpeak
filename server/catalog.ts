import { detailCacheMs, withoutScores, currentTitle } from '../shared/freshness.ts'
import { film, filmSearch } from './film.ts'
import { game, anime, gameSearch, animeSearch } from './other.ts'
import { cached, optional } from './network.ts'
import { type Card, type Title, validId } from '../shared/model.ts'
import { picks } from '../shared/picks.ts'
import { snapshot } from './snapshots.ts'
import { observations } from './observations.ts'
import { displayRatings } from './imdb/runtime.ts'

const titles = snapshot<Title[]>('selection')
export function selection(): Title[] {
  return titles.map(withoutScores)
}
export function lookup(id: string): Promise<Title> {
  if (!validId.test(id)) throw Error('Identifiant invalide')
  return cached('detail:' + id, detailCacheMs, async () => {
    const title = await (id.startsWith('game-')
      ? game(id)
      : id.startsWith('anime-')
        ? anime(id)
        : film(id))
    try {
      return observations().update(title)
    } catch {
      return title
    }
  })
}
export async function detail(id: string) {
  const item = await optional(lookup(id))
  if (item) return displayRatings(currentTitle(item, Date.now()))
  if (validId.test(id)) {
    try {
      const prior = observations().read(id)
      if (prior) return displayRatings(prior)
    } catch {
      /* The external provider and local cache are both unavailable. */
    }
  }
  const old = selection().find((s) => s.id === id)
  return old ? displayRatings(old) : undefined
}
export const fold = (q: string) =>
  q
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
export async function search(q: string): Promise<Card[]> {
  return cached('search:' + fold(q), 300000, async () => {
    const jobs = [filmSearch(q, true), filmSearch(q, false), gameSearch(q), animeSearch(q)]
    const lists = await Promise.all(jobs.map(optional))
    const results = [...picks.filter((p) => fold(p.name).includes(fold(q)))]
    if (!results.length && lists.every((list) => list == null)) throw Error('Recherche indisponible')
    for (let i = 0; i < 7; i++) for (const list of lists) if (list?.[i]) results.push(list[i])
    const index = new Map<string, Card>()
    for (const item of results) if (validId.test(item.id)) index.set(item.id, item)
    return Array.from(index.values()).sort(
      (a, b) => Number(fold(b.name) === fold(q)) - Number(fold(a.name) === fold(q)),
    )
  })
}
