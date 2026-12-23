import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aggregate, mergeCommunity, mean, validId, type Episode } from '../shared/model.ts'
import { rating, attachEpisodes, unique } from '../server/ratings.ts'
import { selection } from '../server/catalog.ts'
import { findPicks } from '../server/mcp.ts'

test('Normalisation, doublons et recommandations', () => {
  const ratings = unique([
    rating('IMDb', 'IMDb Datasets', '', 8.2, 10, 45001),
    rating('TMDB', 'TMDB', '', 7.2),
    rating('Steam', 'Steam', '', 96, 100, 10, true),
    rating('IMDb', 'GraphQL', '', 8.3),
    rating('Trakt', 'Trakt', '', 7.4),
  ])
  assert.equal(ratings.length, 4)
  assert.equal(ratings[0].count, 45001)
  assert.equal(ratings[2].positive, true)
  assert.ok(Math.abs(aggregate(ratings)! - 7.6) < 1e-8)
  assert.equal(aggregate([ratings[2]]), null)
  for (const x of ['N/A', NaN, null, undefined, 11, -1])
    assert.equal(rating('test', '', '', x), undefined)
  assert.equal(mean([]), null)
})
test('Épisodes non contigus et conflits de saisons', () => {
  const row: Episode = { s: 2, e: 3, name: 'Trois', scores: {} }
  attachEpisodes(
    [row],
    [
      [1, 3, 7],
      [2, 3, 8.5],
      [2, 3, null],
    ],
    'A',
    (p) => p,
  )
  assert.deepEqual(row.scores, { A: 8.5 })
})
test('Aucun vote inventé dans le catalogue et fusion sans mutation', () => {
  const title = selection()[0]
  assert.equal(title.episodes.length, 62)
  assert.equal(
    title.ratings.some((r) => r.source === 'Watch Peak'),
    false,
  )
  const merged = mergeCommunity(title, [
    { season: 1, episode: 1, score: 8.1, votes: 2 },
    { season: 0, episode: 0, score: 9, votes: 1 },
  ])
  assert.equal(merged.ratings.at(-1)?.value, 9)
  assert.equal(merged.episodes[0].scores['Watch Peak'], 8.1)
  assert.equal(title.episodes[0].scores['Watch Peak'], undefined)
})
test('La recherche API ne transmet pas les données tierces', () => {
  assert.deepEqual(Object.keys(findPicks('evades')[0]), ['id', 'name', 'kind', 'year'])
  for (const p of findPicks('')) assert.ok(validId.test(p.id))
  for (const s of ['../foo', 'game--1', 'movie-2', 'tv-3?foo', 'movie-tt1234567/'])
    assert.ok(!validId.test(s))
})
