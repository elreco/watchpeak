import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audienceInput } from '../server/audience.ts'
import { audienceData, episodePageSize } from '../shared/audience.ts'
import { currentTitle, mergeObservations } from '../shared/freshness.ts'
import { home, type Title } from '../shared/model.ts'
import { makeRequest } from '../shared/requests.ts'

const now = Date.now()
const title: Title = {
  id: home,
  kind: 'series',
  year: '2008',
  name: 'Breaking Bad',
  genres: [],
  fetchedAt: new Date(now).toISOString(),
  ratings: [
    {
      source: 'IMDb',
      via: 'IMDb Datasets',
      value: 9,
      raw: '9/10',
      url: 'https://www.imdb.com/',
      count: 815,
      cacheAt: now,
    },
    { source: 'AlloCiné', via: 'AlloCiné', value: 8, raw: '4/5', url: '', cacheAt: now },
    { source: 'IGDB presse', via: 'IGDB', value: 10, raw: '100/100', url: '' },
    { source: 'AlloCiné presse', via: 'AlloCiné', value: 10, raw: '5/5', url: '', cacheAt: now },
    { source: 'Steam', via: 'Steam', raw: '95 %', value: 9.5, positive: true, url: '', count: 42 },
  ],
  imdbDaily: { personal: false, publishedAt: now, runDate: '2026-01-01' },
  episodes: Array.from({ length: 53 }, (_, i) => ({
    s: i === 52 ? 2 : 1,
    e: i + 1,
    name: 'Ep ' + (i + 1),
    scores: { IMDb: 7, TVmaze: 8, 'IGDB presse': 9 },
    imdbVotes: 76,
    voteCounts: { TVmaze: 5 },
    cacheAt: { IMDb: now },
  })),
}
const members = [
  { season: 0, episode: 0, score: 7, votes: 21 },
  { season: 1, episode: 1, score: 9, votes: 2 },
]
test('La fiche publique converge avec les connecteurs et sépare notes, compteurs et recommandations', () => {
  const data = audienceData(title, members, { season: 1 })
  assert.equal(data.average, 8)
  assert.deepEqual(
    data.ratings.map((r) => [r.source, r.score, r.votes, r.percent]),
    [
      ['Watch Peak', 7, 21, null],
      ['IMDb', 9, 815, null],
      ['AlloCiné', 8, null, null],
      ['Steam', null, 42, 95],
    ],
  )
  assert.equal(data.ratings[2].raw, '4/5')
  assert.deepEqual(data.seasons, [1, 2])
  assert.equal(data.episodes.length, episodePageSize)
  assert.equal(data.episodes[0].average, 8)
  assert.deepEqual(
    data.episodes[0].ratings.map((r) => r.votes),
    [2, 76, 5],
  )
  assert.equal(data.episodes[1].average, 7.5)
  assert.equal(data.nextOffset, episodePageSize)
  const last = audienceData(title, members, { source: 'IMDb', season: 1, offset: data.nextOffset! })
  assert.equal(last.episodes[0].episode, 51)
  assert.equal(last.episodes[0].average, 7)
  assert.equal(last.nextOffset, null)
  assert.equal(last.episodes.length, 2)
  assert.deepEqual(
    last.ratings.map((r) => r.source),
    ['IMDb'],
  )
  assert.doesNotMatch(JSON.stringify(data), /presse|cacheAt|user_id|publishedAt/)
})
test('Les absences et les retraits ne valent jamais zéro. Les notes personnelles IMDb restent locales', () => {
  const result = audienceData(title, [], {})
  assert.equal(result.episodes.length, 0)
  assert.equal(result.ratings[0].votes, 0)
  assert.equal(result.ratings[0].score, null)
  assert.equal(audienceData(title, undefined).ratings[0].votes, null)
  const local = audienceData({ ...title, imdbDaily: { ...title.imdbDaily!, personal: true } }, [], {
    season: 1,
    source: 'IMDb',
  })
  assert.equal(local.average, null)
  assert.deepEqual(local.ratings, [])
  assert.deepEqual(local.episodes[0].ratings, [])
  const limited = audienceData(title, members, { season: 1 }, ['AlloCiné'])
  assert.equal(limited.episodes[0].average, 9)
  assert.equal(limited.average, 7.5)
  assert.equal(limited.episodes[1].average, null)
  const cleaned = currentTitle(title, now)
  const merged = mergeObservations(title, { ...cleaned, ratings: [], episodes: [] })
  for (const entry of [cleaned, merged]) assert.doesNotMatch(JSON.stringify(entry), /presse/)
})
test('Paramètres des saisons et des sources en REST et MCP', () => {
  for (const invalid of [
    { season: 0 },
    { season: 1.5 },
    { offset: 4 },
    { source: 'AlloCiné presse' },
    { source: '__proto__' },
    { season: 1, offset: -1 },
    { secret: 1 },
  ]) {
    assert.equal(audienceInput.safeParse({ id: home, ...invalid }).success, false)
  }
  const input = { id: home, source: 'Watch Peak', season: 2, offset: 50 }
  const rest = makeRequest('https://example.org', 'audience_ratings', input, false)
  assert.equal(
    rest.url,
    'https://example.org/v1/audience/' + home + '?source=Watch+Peak&season=2&offset=50',
  )
  assert.equal(rest.paid, false)
  const rpc = makeRequest('https://example.org', 'audience_ratings', input, true)
  assert.deepEqual(JSON.parse(rpc.body!).params.arguments, input)
})
