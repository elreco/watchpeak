import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cacheTime } from '../server/network.ts'
import { refreshMs } from '../shared/freshness.ts'

test('Une seule lecture Supabase par titre pour les vues simultanées, y compris sans vote', async (t) => {
  process.env.SUPABASE_URL = 'https://test.supabase.invalid'
  process.env.SUPABASE_PUBLISHABLE_KEY = 'test'
  const queries: string[] = []
  let fail = false
  let withdrawn = false
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(String(url), 'https://test.supabase.invalid/rest/v1/rpc/wp_score_details')
    const { media } = JSON.parse(String(init.body))
    queries.push(media)
    if (fail) return Response.json({ message: 'unavailable' }, { status: 400 })
    const data =
      media === 'game-1' || withdrawn
        ? []
        : [{ season: 0, episode: 0, score: 9, votes: 42, distribution: [0, 0, 0, 0, 0, 0, 0, 0, 42, 0] }]
    return Response.json(data)
  })
  const { community } = await import('../server/community.ts')
  const { votes } = await import('../server/mcp.ts')
  const start = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now: start })
  const results = await Promise.all(Array.from({ length: 100 }, () => community('game-1')))
  assert.ok(results.every((rows) => rows.length === 0 && cacheTime(rows) === start))
  assert.equal((await votes('game-1')).overall, null)
  assert.deepEqual((await votes('game-2')).overall, { season: 0, episode: 0, score: 9, votes: 42 })
  assert.equal((await community('game-2'))[0].distribution?.[8], 42)
  assert.deepEqual(queries, ['game-1', 'game-2'])
  t.mock.timers.tick(refreshMs - 1)
  assert.equal(cacheTime(await community('game-1')), start)
  t.mock.timers.tick(1)
  assert.equal(cacheTime(await community('game-1')), start + refreshMs)
  assert.deepEqual(queries, ['game-1', 'game-2', 'game-1'])
  fail = true
  await assert.rejects(community('game-3'))
  fail = false
  assert.equal((await community('game-3'))[0].votes, 42)
  assert.equal(queries.length, 5)
  fail = true
  const saved = await community('game-2')
  assert.equal(cacheTime(saved), start)
  assert.equal(saved[0].votes, 42)
  fail = false
  withdrawn = true
  t.mock.timers.tick(refreshMs)
  assert.deepEqual(await community('game-2'), [])
  fail = true
  t.mock.timers.tick(refreshMs)
  assert.deepEqual(await community('game-2'), [])
})
