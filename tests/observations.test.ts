import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openObservations } from '../server/observations.ts'
import { detail } from '../server/catalog.ts'
import { mergeCommunity, type Title } from '../shared/model.ts'
import { mergeObservations, currentTitle, detailCacheMs } from '../shared/freshness.ts'

const year = 365 * 86400000
const stamp = Date.now() - year
const title: Title = {
  id: 'series-tt0903747',
  kind: 'series',
  name: 'Example',
  genres: [],
  year: '2008',
  fetchedAt: new Date(stamp).toISOString(),
  ratings: [{ source: 'Trakt', via: 'Trakt', value: 8, raw: '8/10', url: '', cacheAt: stamp }],
  episodes: [
    { s: 1, e: 1, name: 'Pilot', imdbId: 'tt1234567', scores: { Trakt: 8 }, cacheAt: { Trakt: stamp } },
  ],
}

test('Redémarrage et réponse plus ancienne · seule une nouvelle observation remplace le score', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wp-test-'))
  const file = join(dir, 'providers.sqlite')
  let store = openObservations(file)
  try {
    store.update(title)
    store.close()
    store = openObservations(file)
    assert.deepEqual(store.read(title.id), title)
    const missing = { ...title, fetchedAt: new Date().toISOString(), ratings: [], episodes: [] }
    const fallback = store.update(missing)
    assert.deepEqual(fallback.ratings, title.ratings)
    assert.deepEqual(fallback.episodes, title.episodes)
    const response = (at: number) => ({
      ...missing,
      ratings: [{ ...title.ratings[0], value: 9, raw: '9/10', cacheAt: at }],
      episodes: [{ ...title.episodes[0], scores: { Trakt: 9 }, cacheAt: { Trakt: at } }],
    })
    const older = store.update(response(stamp - 1000))
    assert.deepEqual(older.ratings, title.ratings)
    assert.deepEqual(older.episodes, title.episodes)
    const newer = response(stamp + 1000)
    assert.deepEqual(store.update(newer), newer)
    const mismatch = store.update({
      ...missing,
      episodes: [{ ...title.episodes[0], imdbId: 'tt1234568', scores: {} }],
    })
    assert.deepEqual(mismatch.episodes[0].scores, {})
    assert.equal(store.read('series-tt1234567'), undefined)
    assert.throws(
      () => store.update(mergeCommunity(title, [{ season: 1, episode: 1, score: 10, votes: 1 }])),
      /upstream/,
    )
  } finally {
    store.close()
    unlinkSync(file)
    rmdirSync(dir)
  }
})

test('Un échec complet de Steam conserve les avis puis la collecte suivante les actualise', async (t) => {
  let positive = 90
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!positive) throw Error('offline')
    if (String(url).includes('appdetails'))
      return Response.json({ '1234': { data: { name: 'Example' } } })
    if (String(url).includes('GetAppReviews'))
      return Response.json({
        response: { query_summary: { total_positive: positive, total_reviews: 100 } },
      })
    throw Error('unavailable')
  })
  const original = await detail('game-1234')
  assert.equal(original?.ratings[0].value, 9)
  positive = 0
  t.mock.timers.tick(year)
  assert.deepEqual((await detail('game-1234'))?.ratings, original?.ratings)
  positive = 95
  t.mock.timers.tick(detailCacheMs + 1)
  assert.equal((await detail('game-1234'))?.ratings[0].value, 9.5)
})

test('Une réindexation IMDb garde les notes du même fichier, jamais un vote Watch Peak retiré', () => {
  const daily: Title = {
    ...title,
    imdbDaily: {
      publishedAt: stamp,
      personal: false,
      runDate: new Date(stamp).toISOString().slice(0, 10),
    },
    ratings: [{ ...title.ratings[0], source: 'IMDb', via: 'IMDb Datasets' }],
    episodes: [{ ...title.episodes[0], scores: { IMDb: 9 }, imdbVotes: 321, cacheAt: { IMDb: stamp } }],
  }
  const voted = mergeCommunity(daily, [
    { season: 1, episode: 1, score: 10, votes: 1 },
    { season: 0, episode: 0, score: 8, votes: 1 },
  ])
  const latest = currentTitle(
    mergeObservations(voted, { ...title, episodes: [], fetchedAt: new Date().toISOString() }),
    Date.now(),
  )
  assert.deepEqual(latest.imdbDaily, daily.imdbDaily)
  assert.equal(latest.ratings.find((r) => r.source === 'IMDb')?.value, 8)
  assert.ok(!latest.ratings.some((r) => r.source === 'Watch Peak'))
  assert.deepEqual(latest.episodes, daily.episodes)
  assert.deepEqual(mergeCommunity(voted, []), daily)
  const partner = mergeObservations(daily, {
    ...title,
    ratings: [{ ...title.ratings[0], source: 'IMDb', via: 'IMDb', value: 9 }],
  })
  assert.equal(partner.imdbDaily, undefined)
  assert.equal(partner.episodes[0].scores.IMDb, undefined)
  assert.equal(partner.ratings[0].value, 9)
})
