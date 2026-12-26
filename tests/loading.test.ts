import test from 'node:test'
import assert from 'node:assert/strict'
import { comparisonSlots, displayTitle, observeNearbyPicks, suggestionsFor } from '../src/loading.ts'
import { refreshMs, withoutScores } from '../shared/freshness.ts'
import type { Title } from '../shared/model.ts'

const time = Date.UTC(2026, 3, 5, 12)
const title: Title = {
  id: 'series-tt0903747',
  kind: 'series',
  name: 'Breaking Bad',
  year: '2008',
  ratings: [{ source: 'IMDb', via: 'IMDb', raw: '9.1/10', url: '', value: 9.1, cacheAt: time }],
  episodes: [{ s: 1, e: 1, name: 'Pilot', scores: { IMDb: 8 }, cacheAt: { IMDb: time } }],
  genres: [],
  fetchedAt: new Date(time).toISOString(),
}

test('Recherche en cours · seules les suggestions correspondant encore à la saisie restent visibles', () => {
  const film = { ...title, id: 'movie-tt15239678', name: 'Dune : Deuxième partie' }
  assert.deepEqual(suggestionsFor('break', [film, title], [title]), [title])
  assert.deepEqual(suggestionsFor('dune deuxie', [title], [film]), [film])
  assert.deepEqual(suggestionsFor('x', [title], []), [])
  assert.deepEqual(suggestionsFor('', [title], [film]), [])
})

test('Actualisation · les dernières notes restent affichées pendant une panne', () => {
  const seed = withoutScores(title)
  const now = time + refreshMs + 1
  assert.equal(displayTitle(seed, title, now), title)
  assert.equal(displayTitle(title, seed, now), title)
  assert.equal(
    displayTitle(title, { ...title, fetchedAt: new Date(time - 1000).toISOString() }, now),
    title,
  )
  const later = time + 365 * 86400000
  assert.equal(displayTitle(seed, title, later), title)
  const newer = { ...title, fetchedAt: new Date(now).toISOString() }
  assert.equal(displayTitle(title, newer, now), newer)
  assert.equal(displayTitle(title, { ...newer, id: 'series-tt1234567' }, now), title)
  assert.equal(displayTitle(newer, seed, later), newer)
})

test('Accueil · charger les notes des affiches proches et suivre le défilement horizontal', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const posters = ['game-1245620', 'game-1086940', 'game-1091500'].map(
    (pickId) => ({ dataset: { pickId } }) as unknown as HTMLElement,
  )
  const row = { querySelectorAll: () => posters } as unknown as HTMLElement
  const calls: string[][] = []
  const observed = new Set<Element>()
  let report!: (changes: { target: Element; isIntersecting: boolean }[]) => void
  const original = globalThis.IntersectionObserver
  t.after(() => {
    if (original) globalThis.IntersectionObserver = original
    else Reflect.deleteProperty(globalThis, 'IntersectionObserver')
  })
  globalThis.IntersectionObserver = class {
    constructor(callback: typeof report) {
      report = callback
    }
    observe(el: Element) {
      observed.add(el)
    }
    disconnect() {
      observed.clear()
    }
  } as unknown as typeof IntersectionObserver
  const stop = observeNearbyPicks(row, (ids) => calls.push(ids))
  assert.deepEqual([...observed], posters)
  const show = (i: number, isIntersecting = true) => report([{ target: posters[i], isIntersecting }])
  show(0)
  show(1)
  t.mock.timers.tick(150)
  assert.deepEqual(calls, [['game-1245620', 'game-1086940']])
  show(0, false)
  show(2)
  t.mock.timers.tick(150)
  assert.deepEqual(calls[1], ['game-1086940', 'game-1091500'])
  show(2, false)
  show(1, false)
  t.mock.timers.tick(150)
  assert.deepEqual(calls[2], [])
  show(0)
  stop?.()
  t.mock.timers.tick(150)
  assert.equal(calls.length, 3)
  assert.equal(observed.size, 0)
})

test('Comparateur · inversion, remplacement et retour conservent les requêtes des titres inchangés', () => {
  const left = title.id,
    right = 'series-tt0944947',
    replacement = 'movie-tt15239678'
  const first = comparisonSlots([left, right])
  const swap = comparisonSlots([right, left], first)
  assert.deepEqual(swap, first)
  const next = comparisonSlots([replacement, left], swap)
  assert.deepEqual(next, [left, replacement])
  assert.deepEqual(comparisonSlots([left, right], next), first)
  const all = comparisonSlots([left, right, replacement, 'game-1', 'anime-2'])
  assert.deepEqual(comparisonSlots(all.toReversed(), all), all)
  const gap = comparisonSlots([right, 'game-1', replacement, 'anime-2'], all)
  assert.deepEqual(gap, ['', right, replacement, 'game-1', 'anime-2'])
  assert.deepEqual(comparisonSlots([replacement, 'game-1', right, 'anime-2', left], gap), all)
})
