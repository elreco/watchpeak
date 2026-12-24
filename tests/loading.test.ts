import test from 'node:test'
import assert from 'node:assert/strict'
import { comparisonSlots, displayTitle, suggestionsFor } from '../src/loading.ts'
import { maxAgeMs, refreshMs, withoutScores } from '../shared/freshness.ts'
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

test('Actualisation · ni disparition anticipée ni prolongation des notes pendant une panne', () => {
  const seed = withoutScores(title)
  const now = time + refreshMs + 1
  assert.equal(displayTitle(seed, title, now), title)
  assert.equal(displayTitle(title, seed, now), title)
  assert.equal(
    displayTitle(title, { ...title, fetchedAt: new Date(time - 1000).toISOString() }, now),
    title,
  )
  const expired = displayTitle(seed, title, time + maxAgeMs)
  assert.deepEqual(expired.ratings, [])
  assert.deepEqual(expired.episodes[0].scores, {})
  const newer = { ...title, fetchedAt: new Date(now).toISOString() }
  assert.equal(displayTitle(title, newer, now), newer)
  assert.equal(displayTitle(title, { ...newer, id: 'series-tt1234567' }, now), title)
  assert.deepEqual(displayTitle(newer, seed, time + maxAgeMs).ratings, [])
})

test('Comparateur · inversion, remplacement et retour conservent les requêtes des titres inchangés', () => {
  const left = title.id,
    right = 'series-tt0944947',
    replacement = 'movie-tt15239678'
  const first = comparisonSlots([left, right])
  const swap = comparisonSlots([right, left], first.slots)
  assert.equal(swap.reversed, true)
  assert.deepEqual(swap.slots, first.slots)
  const next = comparisonSlots([replacement, left], swap.slots)
  assert.deepEqual(next.slots, [left, replacement])
  assert.equal(next.reversed, true)
  assert.deepEqual(comparisonSlots([left, right], next.slots), first)
})
