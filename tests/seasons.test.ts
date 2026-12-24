import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Episode } from '../shared/model.ts'

// Provider availability is read once, at module load in this isolated test file.
process.env.TMDB_API_KEY = 'test'
process.env.TRAKT_CLIENT_ID = 'test'
const { enrichEpisodes } = await import('../server/episodes.ts')
test('Un ancien lot Trakt conserve les notes valides et donne priorité à la saison plus récente', async (t) => {
  const episodes: Episode[] = Array.from({ length: 8 }, (_, i) => ({
    s: 5,
    e: i + 1,
    name: 'Ep',
    date: '2013-09-15',
    scores: {},
  }))
  const ids = [
    'tt2301451',
    'tt0903747',
    'tt9999990',
    'tt9999990',
    'tt9000005',
    'tt9000006',
    'tt9000007',
    'invalid',
  ]
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const path = new URL(address).pathname
    if (path === '/shows/tt0903747')
      return Response.json({ ids: { imdb: 'tt0903747', slug: 'breaking-bad' } })
    if (path === '/shows/breaking-bad/seasons') {
      const eps = ids.map((imdb, i) => ({
        season: 5,
        number: i + 1,
        rating: 10,
        votes: 99,
        ids: { imdb },
        first_aired: i === 4 ? '2014-06-07' : '2013-09-15',
      }))
      return Response.json(
        [{ number: 5, episodes: [...eps, { ...eps[5], ids: { imdb: 'tt9000099' } }] }],
        { headers: { age: '4000' } },
      )
    }
    if (path === '/shows/breaking-bad/seasons/5')
      return Response.json([{ season: 5, number: 7, ids: { imdb: 'tt9900007' }, rating: 9, votes: 8 }], {
        headers: { age: '40' },
      })
    return Response.json({})
  })
  await enrichEpisodes(episodes, 'tt0903747', 167)
  assert.deepEqual(
    episodes.map((ep) => ep.imdbId),
    ['tt2301451', undefined, undefined, undefined, undefined, undefined, 'tt9900007', undefined],
  )
  assert.deepEqual(
    episodes.map((ep) => ep.scores),
    [{ Trakt: 10 }, { Trakt: 10 }, { Trakt: 10 }, { Trakt: 10 }, {}, {}, { Trakt: 9 }, { Trakt: 10 }],
  )
  assert.ok(episodes.every((ep) => ep.imdbVotes === undefined))
})
test('Un lot ancien déclenche au plus cinq requêtes ciblées pour récupérer les notes les plus récentes', async (t) => {
  const episodes: Episode[] = Array.from({ length: 7 }, (_, i) => ({
    s: i + 1,
    e: 1,
    name: 'Ep',
    scores: {},
  }))
  const calls: string[] = []
  let status = 200
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const url = new URL(address)
    if (url.pathname.startsWith('/shows/tt'))
      return Response.json({ ids: { imdb: url.pathname.split('/')[2], slug: 'sample' } })
    calls.push(url.pathname)
    const season = Number(url.pathname.match(/\/seasons?\/(\d+)$/)?.[1])
    if (!season)
      return Response.json(url.hostname.includes('trakt') ? [] : { id: 42 }, {
        status,
        headers: { age: '4000' },
      })
    const headers = { age: season === 6 ? '3600' : '34' }
    return Response.json(
      url.hostname.includes('trakt')
        ? [{ number: 1, season, rating: 7.8, votes: 4 }]
        : {
            episodes: [{ season_number: season, episode_number: 1, vote_average: 8.1, vote_count: 23 }],
          },
      { headers },
    )
  })
  await enrichEpisodes(episodes, 'tt9999921', 42)
  assert.equal(calls.length, 12)
  assert.deepEqual(episodes[1].scores, {})
  assert.deepEqual(episodes[5].scores, { Trakt: 7.8, TMDB: 8.1 })
  assert.deepEqual(episodes[6].scores, { Trakt: 7.8, TMDB: 8.1 })
  assert.ok(episodes[6].cacheAt!.Trakt <= Date.now() - 34000)
  assert.ok(episodes[6].cacheAt!.TMDB <= Date.now() - 34000)
  status = 429
  calls.length = 0
  await enrichEpisodes(episodes, 'tt9999922', 43)
  assert.equal(calls.length, 2)
})

test('Trakt préfère le résultat le plus récent avec la bonne identité et garde le premier si le repli échoue', async (t) => {
  const { moreScores, unique } = await import('../server/ratings.ts')
  const id = 'tt9999923'
  let imdb = id,
    age = '60'
  t.mock.method(globalThis, 'fetch', async (address: string) => {
    const url = new URL(address)
    if (url.hostname !== 'api.trakt.tv') return Response.json({})
    if (url.pathname.endsWith('/ratings'))
      return Response.json({ rating: 10, votes: 2 }, { headers: { age: '3700' } })
    if (url.search) return Response.json({ ids: { imdb }, rating: 8.1, votes: 8 }, { headers: { age } })
    return Response.json({ ids: { imdb: id, slug: 'test' } })
  })
  const read = async () => unique(await moreScores(id, false))
  assert.equal((await read())[0].value, 8.1)
  imdb = 'tt0000001'
  assert.equal((await read())[0].value, 10)
  imdb = id
  age = '3601'
  assert.equal((await read())[0].value, 8.1)
  age = '7200'
  assert.equal((await read())[0].value, 10)
})
