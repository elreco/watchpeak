import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import express from 'express'
import { once } from 'node:events'
import { syncDataset } from '../server/imdb/dataset.ts'
import { mountDataset } from '../server/imdb/local.ts'
import { openDataset } from '../server/imdb/reader.ts'
import {
  currentTitle,
  dailyDeadline,
  maxDailyAgeMs,
  maxAgeMs,
  scoreDeadline,
} from '../shared/freshness.ts'
import { type Title } from '../shared/model.ts'
import { shareSVG } from '../server/share.ts'
import { scope } from '../shared/share.ts'
import { displayRatings } from '../server/imdb/runtime.ts'

const tsv =
  'tconst\taverageRating\tnumVotes\n' +
  'tt9200000\t7.9\t200\ntt9200001\t8.3\t12\ntt9200002\t6.9\t87\ntt9200003\t9.3\t13\ntt9200004\t8.1\t32\n'
const eps =
  'tconst\tparentTconst\tseasonNumber\tepisodeNumber\n' +
  'tt9200001\ttt9200000\t1\t1\ntt9200002\ttt9200000\t1\t2\ntt9200003\ttt9200000\t1\t2\ntt9200004\ttt9200000\t1\t4\ntt9200009\ttt9200000\t1\t5\ntt9200001\ttt9200000\t\\N\t\\N\n'
const sample = (): Title => ({
  id: 'series-tt9200000',
  kind: 'series',
  name: 'Sample',
  year: '2022',
  genres: [],
  ratings: [],
  fetchedAt: new Date().toISOString(),
  episodes: [1, 2, 3, 4, 5].map((e) => ({
    s: 1,
    e,
    name: 'Ep',
    imdbId: e === 4 ? 'tt9200999' : undefined,
    scores: {},
  })),
})

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'wp-index-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'test.sqlite')
  const stamp = Math.floor((Date.now() - 2 * 3600000) / 1000) * 1000
  const day = new Date(stamp).toISOString().slice(0, 10)
  const feed = { stamp, day, id: '1', episodes: eps, ratings: tsv, episodeDay: day, truncate: false }
  const requests: string[] = []
  const http = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (address: string, options: RequestInit = {}) => {
    if (address.startsWith('http://127.0.0.1:')) return http(address, options)
    assert.match(address, /^https:\/\/datasets\.imdbws\.com\/title\.(ratings|episode)\.tsv\.gz$/)
    requests.push(address)
    const ratings = address.includes('ratings')
    if (ratings && new Headers(options.headers).get('if-none-match') === feed.id)
      return new Response(null, { status: 304 })
    const data = gzipSync(ratings ? feed.ratings : feed.episodes)
    return new Response(new Uint8Array(feed.truncate ? data.subarray(0, data.length - 5) : data), {
      headers: {
        'last-modified': new Date(feed.stamp).toUTCString(),
        etag: feed.id,
        'x-amz-meta-run-date': ratings ? feed.day : feed.episodeDay,
      },
    })
  })
  return { file, dir, feed, requests }
}

test('Import direct IMDb, ETag et publication atomique en cas de panne ou de livraison partielle', async (t) => {
  const { file, dir, feed, requests } = await fixture(t)
  const initial = await syncDataset(file)
  assert.equal(initial.totalRatings, 5)
  assert.equal(initial.totalEpisodes, 2)
  assert.equal(initial.publishedAt, feed.stamp)
  assert.deepEqual(await syncDataset(file), initial)
  assert.equal(requests.length, 3)
  feed.id = '2'
  feed.episodeDay = '2001-01-01'
  await assert.rejects(syncDataset(file), /synchronisés/)
  feed.episodeDay = feed.day
  feed.ratings = tsv.replace('7.9', '11.0')
  await assert.rejects(syncDataset(file), /invalide/)
  feed.ratings = tsv.replace('7.9', '8.6')
  feed.truncate = true
  await assert.rejects(syncDataset(file))
  feed.truncate = false
  feed.stamp -= 3600000
  await assert.rejects(syncDataset(file), /antérieure/)
  feed.stamp += 3601000
  assert.deepEqual(await readdir(dir), ['test.sqlite'])
  const old = openDataset(file)
  t.after(() => old.close())
  assert.equal(old.score('tt9200000')?.rating, 7.9)
  await syncDataset(file)
  const db = openDataset(file)
  t.after(() => db.close())
  assert.equal(db.score('tt9200000')?.rating, 8.6)
  assert.equal(old.score('tt9200000')?.rating, 7.9)
})

test('Le fichier personnel date le titre et les épisodes sans modifier le cache public ni les limites GraphQL', async (t) => {
  const { file, feed } = await fixture(t)
  await syncDataset(file)
  const db = openDataset(file)
  t.after(() => db.close())
  const title = sample()
  const local = db.enhance(title)
  assert.equal(local.imdbDaily?.personal, true)
  assert.equal(local.ratings[0].value, 7.9)
  assert.equal(local.ratings[0].count, 200)
  assert.equal(local.ratings[0].cacheAt, feed.stamp)
  assert.deepEqual(
    local.episodes.map((e) => e.scores.IMDb),
    [8.3, undefined, undefined, undefined, undefined],
  )
  assert.equal(local.episodes[0].imdbVotes, 12)
  assert.equal(local.episodes[0].imdbId, 'tt9200001')
  assert.deepEqual(title.ratings, [])
  assert.deepEqual(title.episodes[0].scores, {})
  assert.equal(db.enhance(local), local)
  const anime = db.enhance({ ...sample(), id: 'anime-123', kind: 'anime', imdbSeriesId: 'tt9200000' })
  assert.deepEqual(anime.ratings, [])
  assert.equal(anime.episodes[0].scores.IMDb, 8.3)
  const strict = currentTitle({ ...local, imdbDaily: undefined }, Date.now())
  assert.deepEqual(strict.ratings, [])
  assert.deepEqual(strict.episodes[0].scores, {})
  const deadline = feed.stamp + maxDailyAgeMs
  const page = { ...local, fetchedAt: new Date(deadline - 1000).toISOString() }
  assert.equal(scoreDeadline(page), deadline)
  assert.equal(currentTitle(page, deadline - 1).ratings.length, 1)
  const expired = currentTitle(page, deadline)
  assert.equal(expired.imdbDaily, undefined)
  assert.deepEqual(expired.ratings, [])
  assert.equal(expired.episodes[0].imdbVotes, undefined)
  assert.equal(db.enhance(title, deadline), title)
  assert.equal(currentTitle(local, Date.parse(local.fetchedAt) + maxAgeMs).imdbDaily, undefined)
})

test('Affichage autorisé · attribution, priorité au direct et dates des cartes de partage', async (t) => {
  const { file, feed } = await fixture(t)
  await syncDataset(file)
  const title = sample()
  assert.equal(displayRatings(title), title)
  const db = openDataset(file, 'display')
  t.after(() => db.close())
  const shown = db.enhance(title)
  assert.equal(shown.imdbDaily?.personal, false)
  assert.equal(shown.ratings[0].via, 'IMDb Datasets')
  assert.equal(shown.episodes[0].scores.IMDb, 8.3)
  assert.equal(db.enhance({ ...title, id: 'tv-1', imdbSeriesId: 'tt9200000' }).ratings[0].value, 7.9)
  const params = new URLSearchParams('source=IMDb&lang=en')
  assert.equal(scope(params, shown).source, 'IMDb')
  assert.ok(shareSVG(shown, params).includes('IMDb · Updated daily · ' + feed.day))
  const live = { ...title, ratings: [{ ...shown.ratings[0], via: 'GraphQL', value: 8.5 }] }
  assert.equal(db.enhance(live), live)
  assert.equal(db.enhance(title, feed.stamp + maxDailyAgeMs), title)
})

test('API personnelle IMDb · ordre des identifiants, inconnus, limites et périmètre local', async (t) => {
  const { file } = await fixture(t)
  await syncDataset(file)
  const db = openDataset(file)
  t.after(() => db.close())
  const app = express()
  mountDataset(app, () => db)
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port + '/api/'
  const res = await fetch(base + 'ratings?id=tt9200001&id=tt9999999&id=tt9200001')
  assert.equal(res.headers.get('cache-control'), 'private, no-store')
  assert.equal(res.headers.get('x-imdb-data-date'), db.info.runDate)
  assert.deepEqual(await res.json(), [
    { imdbId: 'tt9200001', rating: 8.3, votes: 12 },
    { imdbId: 'tt9999999', rating: null, votes: null },
    { imdbId: 'tt9200001', rating: 8.3, votes: 12 },
  ])
  assert.equal((await (await fetch(base + 'health')).json()).totalRatings, 5)
  const episodes = await fetch(base + 'episodes?id=tt9200000')
  assert.deepEqual(await episodes.json(), [
    { imdbId: 'tt9200001', season: 1, episode: 1, rating: 8.3, votes: 12 },
    { imdbId: 'tt9200004', season: 1, episode: 4, rating: 8.1, votes: 32 },
  ])
  assert.equal((await fetch(base + 'episodes?id=tt9200000&id=tt9200001')).status, 400)
  assert.equal((await fetch(base + 'ratings?id=bad')).status, 400)
  assert.equal((await fetch(base + 'ratings?' + 'id=tt9200000&'.repeat(101))).status, 400)
  assert.equal(
    (await fetch(base + 'ratings?id=tt9200001', { headers: { origin: 'https://example.com' } })).status,
    403,
  )
  assert.equal(
    (await fetch(base + 'health', { headers: { 'x-forwarded-host': 'example.com' } })).status,
    403,
  )
})

test('Un fichier en retard reste daté, nécessite une confirmation récente et expire à 48 heures', () => {
  const hour = 3600000,
    publishedAt = Date.now() - 29 * hour,
    confirmedAt = Date.now()
  const file = { publishedAt, confirmedAt, personal: false, runDate: '2026-01-01' }
  assert.equal(dailyDeadline(file), confirmedAt + maxAgeMs)
  assert.equal(dailyDeadline({ ...file, personal: true }), publishedAt + maxDailyAgeMs)
  assert.equal(dailyDeadline({ ...file, confirmedAt: publishedAt + 50 * hour }), publishedAt + 48 * hour)
  const title = {
    ...sample(),
    imdbDaily: file,
    ratings: [
      { source: 'IMDb', via: 'IMDb Datasets', value: 8, cacheAt: publishedAt, url: '', raw: '8/10' },
    ],
  }
  assert.equal(currentTitle(title, confirmedAt + maxAgeMs - 1).ratings.length, 1)
  assert.equal(currentTitle(title, confirmedAt + maxAgeMs).ratings.length, 0)
})

test('Les sondes IMDb sont conditionnelles, légères et attendent une publication cohérente', async (t) => {
  const { checkMinutes } = await import('../server/imdb/runtime.ts')
  const { releaseReady } = await import('../server/imdb/dataset.ts')
  const now = Date.now(),
    hour = 3600000
  assert.equal(checkMinutes(now - 21 * hour, now), 5)
  assert.equal(checkMinutes(now - 22 * hour, now), 1)
  assert.equal(maxDailyAgeMs, 27 * hour)
  const previous = {
    etag: 'old',
    publishedAt: now - hour * 23,
    runDate: '2026-01-01',
    importedAt: now,
    totalRatings: 1,
    totalEpisodes: 1,
  }
  let etag = 'old',
    day = '2026-01-01',
    status = 304
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (address: string, options: RequestInit) => {
    const url = new URL(address)
    assert.equal(url.origin, 'https://datasets.imdbws.com')
    assert.equal(options.method, 'HEAD')
    assert.equal(options.redirect, 'error')
    const ratings = url.pathname.includes('ratings')
    const headers = new Headers(options.headers)
    assert.equal(headers.get('if-none-match'), ratings ? 'old' : null)
    assert.equal(headers.get('cache-control'), 'no-cache')
    calls.push(url.pathname)
    return new Response(null, {
      status: ratings ? status : 200,
      headers: { etag, 'x-amz-meta-run-date': ratings ? '2026-01-02' : day },
    })
  })
  assert.equal(await releaseReady(previous), false)
  status = 200
  assert.equal(await releaseReady(previous), false)
  assert.equal(calls.length, 2)
  etag = 'new'
  assert.equal(await releaseReady(previous), false)
  day = '2026-01-02'
  assert.equal(await releaseReady(previous), true)
  assert.equal(calls.length, 6)
  status = 503
  await assert.rejects(releaseReady(previous))
})
