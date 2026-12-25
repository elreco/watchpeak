import { test } from 'node:test'
import assert from 'node:assert/strict'
import { episodeColumns, heatWindow } from '../src/heatmap.ts'

test('La grille conserve les trous et limite les colonnes pour les épisodes en numérotation absolue', () => {
  assert.deepEqual(episodeColumns([3, 1, 3]), [1, 2, 3])
  assert.deepEqual(episodeColumns([1068, 1064, 1068]), [1064, 1068])
})

test('Les commandes sont masquées quand toutes les colonnes tiennent dans la grille', () => {
  assert.equal(heatWindow(5 * 44, 5, 0), null)
  assert.equal(heatWindow(0, 5, 0), null)
  assert.equal(heatWindow(5 * 44 - 1, 5, 0)?.last, 3)
})

test('Les deux axes gardent des colonnes entières aux extrémités, même en cas de rebond', () => {
  for (const [width, count] of [
    [289, 8],
    [535, 16],
    [241, 24],
  ]) {
    const start = heatWindow(width, count, -35)!
    const visible = start.last + 1
    assert.equal(start.first, 0)
    assert.ok(start.pitch >= 44)
    assert.equal(Math.round(start.pitch * visible), width)
    const next = heatWindow(width, count, Math.round(start.pitch * visible))!
    assert.equal(next.first, Math.min(visible, count - visible))
    const end = heatWindow(width, count, 10_000)!
    assert.equal(end.last, count - 1)
    assert.equal(end.first, count - visible)
  }
})
