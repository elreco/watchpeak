import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Episode } from '../shared/model.ts'

// Provider availability is read once, at module load in this isolated test file.
process.env.TMDB_API_KEY = 'test'
process.env.TRAKT_CLIENT_ID = 'test'
const { enrichEpisodes } = await import('../server/episodes.ts')
test('Un lot expiré est remplacé par cinq saisons récentes au plus, sans reprendre les caches expirés', async (t) => {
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
    if (!season) return Response.json({}, { status, headers: { age: '4000' } })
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
  assert.deepEqual(episodes[5].scores, {})
  assert.deepEqual(episodes[6].scores, { Trakt: 7.8, TMDB: 8.1 })
  assert.ok(episodes[6].cacheAt!.Trakt <= Date.now() - 34000)
  assert.ok(episodes[6].cacheAt!.TMDB <= Date.now() - 34000)
  status = 429
  calls.length = 0
  await enrichEpisodes(episodes, 'tt9999922', 43)
  assert.equal(calls.length, 2)
})

test('Trakt exige le même identifiant et un cache valide sur la fiche détaillée de secours', async (t) => {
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
  assert.deepEqual(await read(), [])
  imdb = id
  age = '3601'
  assert.deepEqual(await read(), [])
})
